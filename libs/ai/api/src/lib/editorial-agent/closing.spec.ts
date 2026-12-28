import { EditorialAgentFindingSeverity } from '@prisma/client';

import {
  buildClosingRequest,
  CLOSING_ANSWER_SCHEMA,
  parseClosingAnswer,
} from './closing';

const answer = (value: unknown) => JSON.stringify(value);

describe('buildClosingRequest', () => {
  it('hands over the text, the numbered findings and the rules', () => {
    const request = buildClosingRequest(
      { prompt: 'Du bist der Redigier-Assistent. ', rules: ['Regel A'] },
      'Der Text',
      [
        {
          subAgent: 'Stil',
          severity: EditorialAgentFindingSeverity.INFO,
          quote: 'ein  langer\nSatz',
          message: 'Kürzen.',
        },
      ]
    );

    expect(
      request.system.startsWith('Du bist der Redigier-Assistent.\n\n')
    ).toBe(true);
    expect(request.system).toContain('- Regel A');
    expect(request.system).toContain('at most 4 sentences');
    expect(request.user).toBe(
      '<text>\nDer Text\n</text>\n\n<findings>\n[1 | Stil | info] «ein langer Satz»: Kürzen.\n</findings>'
    );
    expect(request.jsonSchema).toBe(CLOSING_ANSWER_SCHEMA);
  });

  it('says so when nothing was found', () => {
    expect(buildClosingRequest({ prompt: 'p' }, 'Der Text', []).user).toContain(
      '<findings>\nnone\n</findings>'
    );
  });
});

describe('parseClosingAnswer', () => {
  it('reads the summary and the rating of every known finding', () => {
    expect(
      parseClosingAnswer(
        `Here you go: ${answer({
          summary: ' Gut gebaut. ',
          ratings: [
            { finding: 1, relevance: 80.4 },
            { finding: 2, relevance: 'high' },
            { finding: 9, relevance: 10 },
            'nonsense',
          ],
        })}`,
        2
      )
    ).toEqual({ summary: 'Gut gebaut.', ratings: new Map([[1, 80]]) });
  });

  it('cuts a summary off after four sentences', () => {
    expect(
      parseClosingAnswer(
        answer({
          summary: 'Eins. Zwei! Drei? Vier. Fünf. Sechs.',
          ratings: [],
        }),
        0
      ).summary
    ).toBe('Eins. Zwei! Drei? Vier.');
  });

  it.each([
    'Der Text über St. Gallen ist gut. Dr. Meier kommt am 3. Mai vor. Belege die Zahl. Kürze den Schluss.',
    'Du erklärst z. B. die Kosten gut. Art. 5 fehlt, vgl. Abs. 2 im Gesetz. Das Zitat von A. Muster sitzt. Gut!',
    'Le texte sur M. Dupont est bon. Mme. Rey manque. Vérifie le 1. août. Bravo.',
  ])('does not take a dot in a sentence for its end: %s', summary => {
    expect(
      parseClosingAnswer(answer({ summary: `${summary} Zu viel.` }), 0).summary
    ).toBe(summary);
  });

  it('takes an answer without ratings and refuses one that is no JSON', () => {
    expect(parseClosingAnswer(answer({ summary: 'Gut.' }), 3)).toEqual({
      summary: 'Gut.',
      ratings: new Map(),
    });
    expect(() => parseClosingAnswer('Sorry.', 1)).toThrow(
      'The model did not answer with the expected JSON.'
    );
  });
});
