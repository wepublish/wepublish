import { EditorialAgentFindingSeverity } from '@prisma/client';

import {
  parseRelevance,
  parseSubAgentAnswer,
  SUB_AGENT_ANSWER_INSTRUCTIONS,
  SUB_AGENT_ANSWER_SCHEMA,
} from './findings';

const answer = (value: unknown) => JSON.stringify(value);

describe('parseSubAgentAnswer', () => {
  it('reads the summary and the findings of a plain JSON answer', () => {
    expect(
      parseSubAgentAnswer(
        answer({
          summary: 'Zwei Tippfehler.',
          findings: [
            {
              severity: 'warning',
              relevance: 72,
              blockIndex: 2,
              quote: 'Bundesaht',
              message: 'Tippfehler',
              suggestion: 'Bundesrat',
              replacement: 'Bundesrat',
            },
          ],
        }),
        [0, 2]
      )
    ).toEqual({
      summary: 'Zwei Tippfehler.',
      findings: [
        {
          severity: EditorialAgentFindingSeverity.WARNING,
          relevance: 72,
          blockIndex: 2,
          quote: 'Bundesaht',
          message: 'Tippfehler',
          suggestion: 'Bundesrat',
          replacement: 'Bundesrat',
        },
      ],
    });
  });

  it('keeps a replacement only for a quoted passage that it changes', () => {
    const { findings } = parseSubAgentAnswer(
      answer({
        findings: [
          { message: 'a', quote: 'Bundesaht', replacement: ' Bundesrat ' },
          { message: 'b', quote: null, replacement: 'Bundesrat' },
          { message: 'c', quote: 'Bundesrat', replacement: 'Bundesrat' },
          { message: 'd', quote: 'Bundesaht', replacement: 7 },
          { message: 'e', quote: 'Bundesaht' },
        ],
      }),
      []
    );

    expect(findings.map(({ replacement }) => replacement)).toEqual([
      'Bundesrat',
      null,
      null,
      null,
      null,
    ]);
  });

  it('asks for the replacement and keeps block numbers out of the remarks', () => {
    expect(
      SUB_AGENT_ANSWER_SCHEMA.properties.findings.items.required
    ).toContain('replacement');
    expect(SUB_AGENT_ANSWER_INSTRUCTIONS).toContain('"replacement"');
    expect(SUB_AGENT_ANSWER_INSTRUCTIONS).toContain('no block numbers');
  });

  it('asks for the relevance and lets the severity stand in for it', () => {
    expect(
      SUB_AGENT_ANSWER_SCHEMA.properties.findings.items.required
    ).toContain('relevance');
    expect(SUB_AGENT_ANSWER_INSTRUCTIONS).toContain('"relevance"');

    const { findings } = parseSubAgentAnswer(
      answer({
        findings: [
          { message: 'a', severity: 'critical' },
          { message: 'b', severity: 'warning', relevance: 'high' },
          { message: 'c', severity: 'info' },
          { message: 'd', severity: 'info', relevance: 140 },
          { message: 'e', severity: 'critical', relevance: -3 },
          { message: 'f', severity: 'warning', relevance: 54.6 },
        ],
      }),
      []
    );

    expect(findings.map(({ relevance }) => relevance)).toEqual([
      90, 60, 30, 100, 0, 55,
    ]);
  });

  it('knows no relevance for what is not a number', () => {
    expect(parseRelevance(Number.NaN)).toBeNull();
    expect(parseRelevance('80')).toBeNull();
    expect(parseRelevance(80)).toBe(80);
  });

  it('reads JSON wrapped in a code fence or in prose', () => {
    const fenced = '```json\n{"summary":"ok","findings":[]}\n```';
    const prose = 'Hier ist das Resultat: {"summary":"ok","findings":[]} Gruss';

    expect(parseSubAgentAnswer(fenced, [])).toEqual({
      summary: 'ok',
      findings: [],
    });
    expect(parseSubAgentAnswer(prose, [])).toEqual({
      summary: 'ok',
      findings: [],
    });
  });

  it('treats an unknown severity as info', () => {
    const { findings } = parseSubAgentAnswer(
      answer({ findings: [{ severity: 'blocker', message: 'Hm' }] }),
      []
    );

    expect(findings[0].severity).toBe(EditorialAgentFindingSeverity.INFO);
  });

  it('drops a block index the text does not have', () => {
    const { findings } = parseSubAgentAnswer(
      answer({
        findings: [
          { severity: 'info', blockIndex: 7, message: 'a' },
          { severity: 'info', blockIndex: '2', message: 'b' },
          { severity: 'info', blockIndex: 0, message: 'c' },
        ],
      }),
      [0, 2]
    );

    expect(findings.map(({ blockIndex }) => blockIndex)).toEqual([
      null,
      null,
      0,
    ]);
  });

  it('drops findings without a message and empty optional texts', () => {
    const { summary, findings } = parseSubAgentAnswer(
      answer({
        summary: '  ',
        findings: [
          { severity: 'info', message: '  ' },
          {
            severity: 'critical',
            message: 'Wichtig',
            quote: '',
            suggestion: ' ',
          },
          'kaputt',
        ],
      }),
      []
    );

    expect(summary).toBeNull();
    expect(findings).toEqual([
      {
        severity: EditorialAgentFindingSeverity.CRITICAL,
        relevance: 90,
        blockIndex: null,
        quote: null,
        message: 'Wichtig',
        suggestion: null,
        replacement: null,
      },
    ]);
  });

  it('keeps at most 40 findings', () => {
    const { findings } = parseSubAgentAnswer(
      answer({
        findings: Array.from({ length: 60 }, (_, index) => ({
          severity: 'info',
          message: `Hinweis ${index}`,
        })),
      }),
      []
    );

    expect(findings).toHaveLength(40);
  });

  it.each(['', 'Ich kann das nicht beurteilen.', '{"summary": '])(
    'refuses an answer that is not the agreed JSON: %j',
    raw => {
      expect(() => parseSubAgentAnswer(raw, [])).toThrow(
        'The model did not answer with the expected JSON.'
      );
    }
  );

  it('refuses JSON without a findings list', () => {
    expect(() => parseSubAgentAnswer(answer({ summary: 'ok' }), [])).toThrow(
      'The model did not answer with the expected JSON.'
    );
  });
});
