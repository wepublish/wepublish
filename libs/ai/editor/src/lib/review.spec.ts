import {
  EditorialAgentFindingSeverity,
  EditorialAgentRunFragment,
  EditorialAgentRunStatus,
} from '@wepublish/editor/api';

import {
  type FindingEntry,
  anchorBlocks,
  blockKeyOf,
  commentOf,
  defaultRelevance,
  emptyAnchors,
  failuresOf,
  filterFindings,
  findingEntries,
  opinionsOf,
  summarizeRun,
} from './review';

type SubAgentRun = EditorialAgentRunFragment['subAgentRuns'][number];
type Finding = SubAgentRun['findings'][number];

const finding = (overrides: Partial<Finding> = {}): Finding => ({
  __typename: 'EditorialAgentFinding',
  id: 'finding-1',
  severity: EditorialAgentFindingSeverity.Warning,
  relevance: 60,
  blockIndex: 1,
  quote: 'zurük',
  message: 'Tippfehler',
  suggestion: 'zurück',
  replacement: null,
  resolvedAt: null,
  ...overrides,
});

const subAgentRun = (overrides: Partial<SubAgentRun> = {}): SubAgentRun => ({
  __typename: 'EditorialSubAgentRun',
  id: 'sub-run-1',
  subAgentId: 'sub-1',
  name: 'Rechtschreibung',
  status: EditorialAgentRunStatus.Completed,
  summary: null,
  error: null,
  model: 'claude-opus-5-5',
  findings: [finding()],
  ...overrides,
});

const run = (subAgentRuns: SubAgentRun[]): EditorialAgentRunFragment => ({
  __typename: 'EditorialAgentRun',
  id: 'run-1',
  createdAt: '2026-12-15T12:00:00.000Z',
  finishedAt: null,
  status: EditorialAgentRunStatus.Running,
  articleId: 'article-1',
  articleRevisionId: 'revision-1',
  summary: null,
  subAgentRuns,
});

const summarize = (review: EditorialAgentRunFragment | null) =>
  summarizeRun(review, findingEntries(review));

const rated = (...relevances: number[]) =>
  run([
    subAgentRun({
      findings: relevances.map((relevance, index) =>
        finding({ id: `${index + 1}`, relevance })
      ),
    }),
  ]);

const idsOf = (entries: readonly FindingEntry[]) =>
  entries.map(entry => entry.finding.id);

describe('findingEntries', () => {
  it('sorts the findings of all sub-agents by relevance and keeps the order of equals', () => {
    const entries = findingEntries(
      run([
        subAgentRun({
          findings: [
            finding({ id: '1', relevance: 40 }),
            finding({ id: '2', relevance: 80 }),
          ],
        }),
        subAgentRun({
          id: 'sub-run-2',
          name: 'Faktencheck',
          findings: [
            finding({ id: '3', relevance: 95 }),
            finding({ id: '4', relevance: 40 }),
          ],
        }),
      ])
    );

    expect(idsOf(entries)).toEqual(['3', '2', '1', '4']);
    expect(entries[0].subAgent).toBe('Faktencheck');
    expect(findingEntries(null)).toEqual([]);
  });
});

describe('defaultRelevance', () => {
  it.each([
    ['half of an evenly rated review', rated(90, 80, 60, 40, 30, 10), 50],
    ['a review that was rated high', rated(95, 90, 85, 80, 75, 70), 85],
    ['a review that was rated low', rated(40, 30, 20, 10), 30],
    ['a single finding, however irrelevant', rated(20), 20],
    ['findings that are all the same', rated(30, 30, 30), 30],
    ['a review without findings', rated(), 50],
    ['no review', null, 50],
  ])('shows about %s', (_, review, expected) => {
    expect(defaultRelevance(findingEntries(review))).toBe(expected);
  });

  it('shows about half of a review from before the rating', () => {
    const entries = findingEntries(
      rated(...Array(27).fill(30), ...Array(18).fill(60), 90, 90)
    );
    const minRelevance = defaultRelevance(entries);

    expect(minRelevance).toBe(50);
    expect(
      filterFindings(entries, {
        minRelevance,
        subAgents: [],
        showResolved: false,
      })
    ).toHaveLength(20);
  });
});

describe('filterFindings', () => {
  const entries = findingEntries(
    run([
      subAgentRun({
        findings: [
          finding({ id: '1', relevance: 80 }),
          finding({ id: '2', relevance: 49 }),
        ],
      }),
      subAgentRun({
        id: 'sub-run-2',
        name: 'Faktencheck',
        findings: [finding({ id: '3', relevance: 50 })],
      }),
    ])
  );

  it('keeps what is at least as relevant as asked for', () => {
    expect(
      idsOf(
        filterFindings(entries, {
          minRelevance: 50,
          subAgents: [],
          showResolved: false,
        })
      )
    ).toEqual(['1', '3']);
  });

  it('keeps only the chosen sub-agents, and all when none is chosen', () => {
    expect(
      idsOf(
        filterFindings(entries, {
          minRelevance: 0,
          subAgents: ['Faktencheck'],
          showResolved: false,
        })
      )
    ).toEqual(['3']);
    expect(
      filterFindings(entries, {
        minRelevance: 0,
        subAgents: [],
        showResolved: false,
      })
    ).toHaveLength(3);
  });

  it('ignores a chosen sub-agent that is not part of this review', () => {
    expect(
      filterFindings(entries, {
        minRelevance: 0,
        subAgents: ['Presserat'],
        showResolved: false,
      })
    ).toHaveLength(3);
  });

  it('leaves out what is done unless asked for it', () => {
    const withDone = findingEntries(
      run([
        subAgentRun({
          findings: [
            finding({ id: 'open' }),
            finding({ id: 'done', resolvedAt: '2026-12-15T12:05:00.000Z' }),
          ],
        }),
      ])
    );
    const filter = { minRelevance: 0, subAgents: [] };

    expect(
      idsOf(filterFindings(withDone, { ...filter, showResolved: false }))
    ).toEqual(['open']);
    expect(
      idsOf(filterFindings(withDone, { ...filter, showResolved: true }))
    ).toEqual(['open', 'done']);
  });
});

describe('failuresOf', () => {
  const failed = (id: string, name: string, error: string | null) =>
    subAgentRun({
      id,
      name,
      error,
      findings: [],
      status: EditorialAgentRunStatus.Failed,
    });

  it('tells the same error once and names every sub-agent it stopped', () => {
    expect(
      failuresOf(
        run([
          failed('1', 'Stil', '429'),
          subAgentRun({ id: '2' }),
          failed('3', 'Presserat', '429'),
          failed('4', 'Faktencheck', null),
        ])
      )
    ).toEqual([
      { error: '429', subAgents: ['Stil', 'Presserat'], keyRejected: false },
      { error: '', subAgents: ['Faktencheck'], keyRejected: false },
    ]);
    expect(failuresOf(null)).toEqual([]);
  });

  it.each([
    'We.Assist answered 401: Authentication Error, Invalid API key provided.',
    'Claude rejected the API key.',
  ])('recognises a rejected API key (%s)', error => {
    expect(failuresOf(run([failed('1', 'Stil', error)]))[0].keyRejected).toBe(
      true
    );
  });
});

describe('anchorBlocks', () => {
  it('ties the block numbers of a new review to the blocks on screen', () => {
    expect(
      anchorBlocks(emptyAnchors, 'run-1', ['a', 'b', 'c'], 'same')
    ).toEqual({
      runId: 'run-1',
      anchors: ['a', 'b', 'c'],
      keys: ['a', 'b', 'c'],
    });
  });

  it('returns the same state while nothing changed, so a render can compare it', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b'], 'same');

    expect(anchorBlocks(state, 'run-1', ['a', 'b'], 'same')).toBe(state);
  });

  it('keeps following blocks that were moved, added or removed', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b', 'c'], 'same');
    const edited = anchorBlocks(state, 'run-1', ['new', 'c', 'a'], 'same');

    expect(edited.anchors).toEqual(['a', 'b', 'c']);
    expect(edited.keys).toEqual(['new', 'c', 'a']);
  });

  it('carries the anchors over by position when a save replaces every key', () => {
    const state = anchorBlocks(
      anchorBlocks(emptyAnchors, 'run-1', ['a', 'b', 'c'], 'same'),
      'run-1',
      ['c', 'new', 'a'],
      'same'
    );

    expect(
      anchorBlocks(state, 'run-1', ['x', 'y', 'z'], 'same').anchors
    ).toEqual(['z', undefined, 'x']);
  });

  it('waits for the blocks when the review arrives before the article', () => {
    const early = anchorBlocks(emptyAnchors, 'run-1', [], 'same');

    expect(anchorBlocks(early, 'run-1', ['a', 'b'], 'same').anchors).toEqual([
      'a',
      'b',
    ]);
  });

  it('starts over for another review', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b'], 'same');

    expect(anchorBlocks(state, 'run-2', ['b', 'a'], 'same')).toEqual({
      runId: 'run-2',
      anchors: ['b', 'a'],
      keys: ['b', 'a'],
    });
  });

  it('forgets the anchors without a review', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a'], 'same');

    expect(anchorBlocks(state, undefined, ['a'], 'same')).toEqual({
      runId: undefined,
      anchors: [],
      keys: ['a'],
    });
  });
  it('does not tie a review of another version before it knows where its blocks are', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b'], null);

    expect(state).toEqual({ runId: 'run-1', anchors: [], keys: ['a', 'b'] });
    expect(anchorBlocks(state, 'run-1', ['a', 'b'], null)).toBe(state);
  });

  it('ties it once the article on screen turns out to be the reviewed one', () => {
    const waiting = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b'], null);

    expect(anchorBlocks(waiting, 'run-1', ['a', 'b'], 'same').anchors).toEqual([
      'a',
      'b',
    ]);
  });

  it('keeps its anchors when the text is edited after the review', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b'], 'same');

    expect(anchorBlocks(state, 'run-1', ['a', 'b'], null)).toBe(state);
    expect(anchorBlocks(state, 'run-1', ['b', 'a'], null).anchors).toEqual([
      'a',
      'b',
    ]);
  });

  it('ties a review of an earlier version to where its blocks are now', () => {
    const waiting = anchorBlocks(emptyAnchors, 'run-1', ['a', 'b', 'c'], null);
    const placed = anchorBlocks(
      waiting,
      'run-1',
      ['a', 'b', 'c'],
      [2, null, 0]
    );

    expect(placed.anchors).toEqual(['c', undefined, 'a']);
    expect(anchorBlocks(placed, 'run-1', ['a', 'b', 'c'], [2, null, 0])).toBe(
      placed
    );
  });

  it('waits for the blocks when their places arrive first', () => {
    const early = anchorBlocks(emptyAnchors, 'run-1', [], [1, 0]);

    expect(anchorBlocks(early, 'run-1', [], [1, 0])).toBe(early);
    expect(anchorBlocks(early, 'run-1', ['a', 'b'], [1, 0]).anchors).toEqual([
      'b',
      'a',
    ]);
  });

  it('settles when the reviewed version is gone', () => {
    const state = anchorBlocks(emptyAnchors, 'run-1', ['a'], []);

    expect(state.anchors).toEqual([]);
    expect(anchorBlocks(state, 'run-1', ['a'], [])).toBe(state);
  });
});

describe('summarizeRun', () => {
  it('counts the open findings and how far the review is', () => {
    const summary = summarize(
      run([
        subAgentRun({
          findings: [
            finding({ id: '1', severity: EditorialAgentFindingSeverity.Info }),
            finding({ id: '2' }),
            finding({
              id: '3',
              severity: EditorialAgentFindingSeverity.Critical,
              resolvedAt: '2026-12-15T12:05:00.000Z',
            }),
          ],
        }),
        subAgentRun({
          id: 'sub-run-2',
          status: EditorialAgentRunStatus.Running,
          findings: [],
        }),
        subAgentRun({
          id: 'sub-run-3',
          status: EditorialAgentRunStatus.Failed,
          findings: [],
        }),
      ])
    );

    expect(summary).toEqual({
      total: 3,
      open: 2,
      tone: 'warning',
      finished: 2,
      failed: 1,
      stopped: 0,
      subAgents: 3,
    });
  });

  it('does not count what was stopped as finished or failed', () => {
    expect(
      summarize(
        run([
          subAgentRun(),
          subAgentRun({
            id: 'sub-run-2',
            status: EditorialAgentRunStatus.Stopped,
            findings: [],
          }),
        ])
      )
    ).toMatchObject({ finished: 1, failed: 0, stopped: 1, subAgents: 2 });
  });

  it('is calm about a text without findings', () => {
    expect(summarize(run([subAgentRun({ findings: [] })]))).toMatchObject({
      total: 0,
      open: 0,
      tone: 'info',
    });
    expect(summarize(null)).toEqual({
      total: 0,
      open: 0,
      tone: 'info',
      finished: 0,
      failed: 0,
      stopped: 0,
      subAgents: 0,
    });
  });
});

describe('opinionsOf', () => {
  it('lists what the sub-agents say, and leaves out those with nothing to say', () => {
    expect(opinionsOf(null)).toEqual([]);
    expect(
      opinionsOf(
        run([
          subAgentRun({
            id: 'a',
            summary: 'Ein Tippfehler.',
            findings: [
              finding({ id: '1' }),
              finding({ id: '2', resolvedAt: '2026-12-15T12:05:00.000Z' }),
            ],
          }),
          subAgentRun({ id: 'b', name: 'Faktencheck' }),
          subAgentRun({ id: 'c', name: 'Stil', findings: [] }),
        ])
      )
    ).toEqual([
      { id: 'a', name: 'Rechtschreibung', summary: 'Ein Tippfehler.', open: 1 },
      { id: 'b', name: 'Faktencheck', summary: null, open: 1 },
    ]);
  });
});

describe('commentOf', () => {
  it('sits at the quoted passage, in the block the reviewer named', () => {
    expect(commentOf(finding(), ['a', 'b'], undefined)).toEqual({
      id: 'finding-1',
      tone: 'warning',
      text: 'zurük',
      blockKey: 'b',
      muted: false,
    });
  });

  it('is muted once the finding is done', () => {
    expect(
      commentOf(
        finding({ quote: null, resolvedAt: '2026-12-15T12:05:00.000Z' }),
        [],
        undefined
      )
    ).toMatchObject({ text: null, blockKey: undefined, muted: true });
  });

  it('moves to the new wording once the suggestion is in the text', () => {
    const applied = (replacement: string) =>
      commentOf(finding(), ['a', 'b'], {
        status: 'applied',
        edits: [{ blockKey: 'a', original: 'zurük', replacement }],
        note: null,
        undo: () => undefined,
      });

    expect(applied('zurück')).toEqual({
      id: 'finding-1',
      tone: 'success',
      text: 'zurück',
      blockKey: 'a',
    });
    expect(applied('')).toMatchObject({ text: null, blockKey: 'a' });
  });
});

describe('blockKeyOf', () => {
  it('names the block a finding is about, as long as it is still known', () => {
    const anchors = ['title', undefined, 'body'];

    expect(blockKeyOf(finding({ blockIndex: 2 }), anchors)).toBe('body');
    expect(blockKeyOf(finding({ blockIndex: 1 }), anchors)).toBeUndefined();
    expect(blockKeyOf(finding({ blockIndex: 7 }), anchors)).toBeUndefined();
    expect(blockKeyOf(finding({ blockIndex: null }), anchors)).toBeUndefined();
  });
});
