import {
  EditorialAgentFindingFragment,
  EditorialAgentFindingSeverity,
  EditorialAgentRunFragment,
  EditorialAgentRunStatus,
} from '@wepublish/editor/api';
import type { BlockComment, BlockCommentTone } from '@wepublish/ui/editor';

export type BlockAnchors = {
  runId: string | undefined;
  anchors: readonly (string | undefined)[];
  keys: readonly string[];
};

/** What weighing and counting findings needs to know about one. */
export type WeighedFinding = Pick<
  EditorialAgentFindingFragment,
  'severity' | 'relevance' | 'resolvedAt'
>;

export type FindingEntry<
  Finding extends WeighedFinding = EditorialAgentFindingFragment,
> = {
  subAgent: string;
  finding: Finding;
};

export type ReviewedRun<Finding extends WeighedFinding> = {
  subAgentRuns: readonly {
    name: string;
    status: EditorialAgentRunStatus;
    findings: readonly Finding[];
  }[];
};

export type FindingFilter = {
  minRelevance: number;
  subAgents: readonly string[];
  showResolved: boolean;
};

export type AppliedEdit = {
  blockKey?: string;
  original: string;
  replacement: string;
};

export type SuggestionChange =
  | { status: 'drafting' }
  | { status: 'declined'; note: string | null }
  | { status: 'unplaced'; edits: AppliedEdit[]; note: string | null }
  | {
      status: 'applied';
      edits: AppliedEdit[];
      note: string | null;
      undo: () => void;
    };

export type RunFailure = {
  error: string;
  subAgents: string[];
  keyRejected: boolean;
};

export type Opinion = {
  id: string;
  name: string;
  summary: string | null;
  open: number;
};

export type RunSummary = {
  total: number;
  open: number;
  tone: BlockCommentTone;
  finished: number;
  failed: number;
  stopped: number;
  subAgents: number;
};

// Where the reviewed blocks are on screen: right there, at these positions of
// the current version, or not known yet.
export type BlockPlaces = 'same' | readonly (number | null)[] | null;

export const emptyAnchors: BlockAnchors = {
  runId: undefined,
  anchors: [],
  keys: [],
};

export const RELEVANCE_STEP = 5;

// From this share of unseen text on (in percent), another review is worth it.
export const MUCH_NEW_TEXT = 20;

const DEFAULT_RELEVANCE = 50;

const KEY_REJECTED = /answered 401|rejected the API key/;

const TONES: Record<EditorialAgentFindingSeverity, BlockCommentTone> = {
  [EditorialAgentFindingSeverity.Info]: 'info',
  [EditorialAgentFindingSeverity.Warning]: 'warning',
  [EditorialAgentFindingSeverity.Critical]: 'error',
};

const TONE_ORDER: readonly BlockCommentTone[] = ['info', 'warning', 'error'];

export const toneOf = (
  severity: EditorialAgentFindingSeverity
): BlockCommentTone => TONES[severity];

const strongestTone = (findings: readonly WeighedFinding[]): BlockCommentTone =>
  findings.reduce<BlockCommentTone>((tone, { severity }) => {
    const next = toneOf(severity);

    return TONE_ORDER.indexOf(next) > TONE_ORDER.indexOf(tone) ? next : tone;
  }, 'info');

const sameKeys = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((key, index) => key === right[index]);

export function anchorBlocks(
  state: BlockAnchors,
  runId: string | undefined,
  keys: readonly string[],
  places: BlockPlaces
): BlockAnchors {
  if (!runId) {
    return (
        state.runId === undefined &&
          !state.anchors.length &&
          sameKeys(state.keys, keys)
      ) ?
        state
      : { runId: undefined, anchors: [], keys };
  }

  if (runId !== state.runId || !state.anchors.length) {
    if (places?.length && keys.length) {
      return {
        runId,
        anchors:
          places === 'same' ? keys : (
            places.map(place => (place === null ? undefined : keys[place]))
          ),
        keys,
      };
    }

    return (
        runId === state.runId &&
          !state.anchors.length &&
          sameKeys(state.keys, keys)
      ) ?
        state
      : { runId, anchors: [], keys };
  }

  if (sameKeys(state.keys, keys)) {
    return state;
  }

  const replaced = !state.anchors.some(
    anchor => anchor !== undefined && keys.includes(anchor)
  );

  return {
    runId,
    anchors:
      replaced ?
        state.anchors.map(anchor => {
          const position =
            anchor === undefined ? -1 : state.keys.indexOf(anchor);

          return position === -1 ? undefined : keys[position];
        })
      : state.anchors,
    keys,
  };
}

export const blockKeyOf = (
  { blockIndex }: Pick<EditorialAgentFindingFragment, 'blockIndex'>,
  anchors: readonly (string | undefined)[]
): string | undefined =>
  blockIndex === null || blockIndex === undefined ?
    undefined
  : anchors[blockIndex];

export const findingEntries = <Finding extends WeighedFinding>(
  run: ReviewedRun<Finding> | null | undefined
): FindingEntry<Finding>[] =>
  (run?.subAgentRuns ?? [])
    .flatMap(({ name, findings }) =>
      findings.map((finding): FindingEntry<Finding> => ({
        subAgent: name,
        finding,
      }))
    )
    .sort((left, right) => right.finding.relevance - left.finding.relevance);

// The step of the filter that comes closest to showing half of the findings,
// and never hides all of them. Models differ in how high they rate.
export function defaultRelevance(
  entries: readonly FindingEntry<WeighedFinding>[]
): number {
  const steps = Array.from(
    { length: 100 / RELEVANCE_STEP + 1 },
    (_, index) => index * RELEVANCE_STEP
  ).sort(
    (left, right) =>
      Math.abs(left - DEFAULT_RELEVANCE) - Math.abs(right - DEFAULT_RELEVANCE)
  );
  let best = DEFAULT_RELEVANCE;
  let smallestGap = Number.POSITIVE_INFINITY;

  for (const step of steps) {
    const shown = entries.filter(
      ({ finding }) => finding.relevance >= step
    ).length;
    const gap = Math.abs(shown - entries.length / 2);

    if (shown && gap < smallestGap) {
      best = step;
      smallestGap = gap;
    }
  }

  return best;
}

export const isResolved = ({ finding }: FindingEntry<WeighedFinding>) =>
  !!finding.resolvedAt;

export function filterFindings<Finding extends WeighedFinding>(
  entries: readonly FindingEntry<Finding>[],
  { minRelevance, subAgents, showResolved }: FindingFilter
): FindingEntry<Finding>[] {
  const known = subAgents.filter(name =>
    entries.some(({ subAgent }) => subAgent === name)
  );

  return entries.filter(
    entry =>
      entry.finding.relevance >= minRelevance &&
      (!known.length || known.includes(entry.subAgent)) &&
      (showResolved || !isResolved(entry))
  );
}

export function failuresOf(
  run: EditorialAgentRunFragment | null | undefined
): RunFailure[] {
  const failures = new Map<string, string[]>();

  for (const { name, status, error } of run?.subAgentRuns ?? []) {
    if (status === EditorialAgentRunStatus.Failed) {
      failures.set(error ?? '', [...(failures.get(error ?? '') ?? []), name]);
    }
  }

  return [...failures].map(([error, subAgents]) => ({
    error,
    subAgents,
    keyRejected: KEY_REJECTED.test(error),
  }));
}

export function summarizeRun(
  run: ReviewedRun<WeighedFinding> | null | undefined,
  entries: readonly FindingEntry<WeighedFinding>[]
): RunSummary {
  const { Completed, Failed, Stopped } = EditorialAgentRunStatus;
  const subAgentRuns = run?.subAgentRuns ?? [];
  const count = (wanted: EditorialAgentRunStatus) =>
    subAgentRuns.filter(({ status }) => status === wanted).length;
  const open = entries
    .map(({ finding }) => finding)
    .filter(({ resolvedAt }) => !resolvedAt);

  return {
    total: entries.length,
    open: open.length,
    tone: strongestTone(open),
    finished: count(Completed) + count(Failed),
    failed: count(Failed),
    stopped: count(Stopped),
    subAgents: subAgentRuns.length,
  };
}

// What each sub-agent makes of the text, for those who want more than the
// feedback in short.
export const opinionsOf = (
  run: EditorialAgentRunFragment | null | undefined
): Opinion[] =>
  (run?.subAgentRuns ?? [])
    .map(({ id, name, summary, findings }) => ({
      id,
      name,
      summary: summary ?? null,
      open: findings.filter(({ resolvedAt }) => !resolvedAt).length,
    }))
    .filter(({ summary, open }) => summary || open);

export function commentOf(
  finding: EditorialAgentFindingFragment,
  anchors: readonly (string | undefined)[],
  change: SuggestionChange | undefined
): BlockComment {
  if (change?.status === 'applied') {
    const [{ replacement, blockKey }] = change.edits;

    return {
      id: finding.id,
      tone: 'success',
      text: replacement || null,
      blockKey,
    };
  }

  return {
    id: finding.id,
    tone: toneOf(finding.severity),
    text: finding.quote ?? null,
    blockKey: blockKeyOf(finding, anchors),
    muted: !!finding.resolvedAt,
  };
}
