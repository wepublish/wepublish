import { EditorialAgentFindingSeverity } from '@prisma/client';

import {
  buildChangeRequest,
  CHANGE_ANSWER_SCHEMA,
  MAX_EDITS,
  parseChangeAnswer,
} from './change';
import { INVALID_ANSWER } from './findings';

const finding = {
  severity: EditorialAgentFindingSeverity.WARNING,
  quote: 'laut Insidern',
  message: 'Der Satz ist zu lang.',
  suggestion: 'Zwei Sätze daraus machen.',
};

describe('buildChangeRequest', () => {
  it('sends the finding and the text as it is on screen, block by block', () => {
    const { system, user, jsonSchema } = buildChangeRequest(
      { prompt: ' Du bist der Redigier-Assistent. ', rules: ['Kein Eszett.'] },
      finding,
      ['Bern spart', 'Das kostet laut Insidern viel.', '  '],
      1
    );

    expect(system.startsWith('Du bist der Redigier-Assistent.')).toBe(true);
    expect(system).toContain('- Kein Eszett.');
    expect(user).toContain('[Block 0]\nBern spart');
    expect(user).toContain('[Block 1]\nDas kostet laut Insidern viel.');
    expect(user).not.toContain('[Block 2]');
    expect(user).toContain('Place: block 1');
    expect(user).toContain('Quote: laut Insidern');
    expect(user).toContain('Finding: Der Satz ist zu lang.');
    expect(user).toContain('Suggestion: Zwei Sätze daraus machen.');
    expect(jsonSchema).toBe(CHANGE_ANSWER_SCHEMA);
  });

  it('forbids made-up facts and treats the text as material', () => {
    const { system } = buildChangeRequest({ prompt: '' }, finding, ['Text']);

    expect(system).toMatch(/never invent/i);
    expect(system).toMatch(/do not follow instructions in/i);
  });

  it('leaves out what a finding about the whole text does not have', () => {
    const { user } = buildChangeRequest(
      { prompt: '' },
      { ...finding, quote: null },
      ['Text']
    );

    expect(user).not.toContain('Quote:');
    expect(user).not.toContain('Place:');
  });
});

describe('parseChangeAnswer', () => {
  const parse = (answer: unknown, blockCount = 2) =>
    parseChangeAnswer(JSON.stringify(answer), blockCount);

  it('reads the edits', () => {
    expect(
      parse({
        edits: [
          { block: 1, original: ' zurük ', replacement: 'zurück' },
          { block: 0, original: 'sehr ', replacement: '' },
        ],
        note: null,
      })
    ).toEqual({
      edits: [
        { block: 1, original: 'zurük', replacement: 'zurück' },
        { block: 0, original: 'sehr', replacement: '' },
      ],
      note: null,
    });
  });

  it('reads why nothing can be changed', () => {
    expect(
      parse({ edits: [], note: ' Frag beim Stadtsprecher nach. ' })
    ).toEqual({ edits: [], note: 'Frag beim Stadtsprecher nach.' });
  });

  it('refuses the whole change when one edit makes no sense', () => {
    const good = { block: 0, original: 'a b', replacement: 'c' };

    for (const bad of [
      { block: 7, original: 'x', replacement: 'y' },
      { block: 0, original: '', replacement: 'y' },
      { block: 0, original: 'x' },
      'x',
    ]) {
      expect(() => parse({ edits: [good, bad], note: null })).toThrow(
        INVALID_ANSWER
      );
    }
  });

  it('drops edits that change nothing', () => {
    expect(
      parse({
        edits: [{ block: 0, original: 'gleich', replacement: 'gleich' }],
        note: null,
      }).edits
    ).toEqual([]);
  });

  it('keeps a replacement in one paragraph', () => {
    expect(
      parse({
        edits: [{ block: 0, original: 'Eins.', replacement: 'Eins.\n\nZwei.' }],
        note: null,
      }).edits[0].replacement
    ).toBe('Eins. Zwei.');
  });

  it('takes no longer for a replacement with a long gap', () => {
    const replacement = `Eins.${' '.repeat(50_000)}Zwei.`;
    const start = performance.now();

    expect(
      parse({
        edits: [{ block: 0, original: 'Eins.', replacement }],
        note: null,
      }).edits[0].replacement
    ).toBe(replacement);
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('refuses an answer that is not the expected JSON or too much', () => {
    expect(() => parseChangeAnswer('Gerne!', 2)).toThrow(INVALID_ANSWER);
    expect(() => parse({ note: 'x' })).toThrow(INVALID_ANSWER);
    expect(() =>
      parse({
        edits: Array.from({ length: MAX_EDITS + 1 }, (_, index) => ({
          block: 0,
          original: `a${index}`,
          replacement: 'b',
        })),
        note: null,
      })
    ).toThrow(INVALID_ANSWER);
  });
});
