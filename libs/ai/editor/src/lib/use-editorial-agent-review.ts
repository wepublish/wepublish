import { useMutation, useQuery } from '@apollo/client/react';
import {
  type EditorialAgentFindingFragment,
  type EditorialAgentRunFragment,
  DraftEditorialAgentChangeDocument,
  DraftEditorialAgentRuleDocument,
  EditorialAgentRunPlacementDocument,
  EditorialAgentRunStatus,
  LatestEditorialAgentRunDocument,
  ResolveEditorialAgentFindingDocument,
  StopEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import {
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import {
  type BlockComment,
  type BlockTextMatch,
  type BlockTextReplacement,
  type PlacedBlockComment,
  enqueueSnackbar,
  findBlock,
  humanizeError,
  locateBlockText,
  readBlockText,
  replaceBlockText,
  useHasPermission,
} from '@wepublish/ui/editor';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type AppliedEdit,
  type FindingEntry,
  type FindingFilter,
  type RunSummary,
  type SuggestionChange,
  MUCH_NEW_TEXT,
  anchorBlocks,
  blockKeyOf,
  commentOf,
  defaultRelevance,
  emptyAnchors,
  filterFindings,
  findingEntries,
  summarizeRun,
} from './review';
import { reviewErrorText, useStartReview } from './start-review';

const runPermissions = [CanRunEditorialAgent.id];
const rulePermissions = [CanUpdateEditorialAgent.id];

const DEFAULT_POLL_INTERVAL_MS = 2500;

const nothingArranged: readonly PlacedBlockComment[] = [];

const NO_USABLE_ANSWER = /expected JSON/;

export type EditorialAgentReviewOptions = {
  articleId: string | undefined;
  revisionId: string | undefined;
  /** Goes up when another version takes the place of the text on screen. */
  textVersion?: number;
  hasChanged: boolean;
  blockKeys: readonly string[];
  readOnly?: boolean;
  save: () => Promise<boolean>;
  /** The comments are in the text; called before one is opened from elsewhere. */
  showText?: () => void;
  pollInterval?: number;
};

export type RuleDraft =
  | { status: 'drafting' }
  | { status: 'drafted'; text: string }
  | { status: 'failed' };

/** A finding on its way to becoming a rule, with the wording of the AI. */
export type RuleFromFinding = {
  finding: EditorialAgentFindingFragment;
  draft: RuleDraft;
};

export type EditorialAgentReview = {
  allowed: boolean;
  open: boolean;
  loading: boolean;
  run: EditorialAgentRunFragment | null;
  summary: RunSummary;
  entries: readonly FindingEntry[];
  shown: readonly FindingEntry[];
  filter: FindingFilter;
  running: boolean;
  starting: boolean;
  stopping: boolean;
  changedFindings: ReadonlySet<string>;
  muchIsNew: boolean;
  hasChanged: boolean;
  startError: string | undefined;
  anchors: readonly (string | undefined)[];
  comments: readonly BlockComment[];
  arranged: readonly PlacedBlockComment[];
  arrange: (placed: readonly PlacedBlockComment[]) => void;
  active: FindingEntry | undefined;
  canAccept: boolean;
  canAddRules: boolean;
  newRule: RuleFromFinding | null;
  setMinRelevance: (minRelevance: number) => void;
  setSubAgents: (names: readonly string[]) => void;
  setShowResolved: (showResolved: boolean) => void;
  showAll: () => void;
  openOverview: () => void;
  closeOverview: () => void;
  openComment: (id: string) => void;
  openFirstComment: () => void;
  stepComment: (by: 1 | -1) => void;
  closeComment: () => void;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  resolve: (finding: EditorialAgentFindingFragment, resolved: boolean) => void;
  finish: (finding: EditorialAgentFindingFragment) => void;
  acceptSuggestion: (finding: EditorialAgentFindingFragment) => void;
  changes: ReadonlyMap<string, SuggestionChange>;
  applySuggestion: (finding: EditorialAgentFindingFragment) => Promise<void>;
  ignoreFinding: (finding: EditorialAgentFindingFragment) => void;
  closeRule: () => void;
};

const onErrorToast = (error: unknown) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

const onWarningToast = (message: string) => {
  enqueueSnackbar(message, { variant: 'warning', autoHideDuration: 8000 });
};

function locate(quote: string, blockKey: string | undefined): BlockTextMatch[] {
  const inBlock =
    blockKey === undefined ? [] : locateBlockText(quote, { blockKey });

  return inBlock.length ? inBlock : locateBlockText(quote);
}

const nextTask = () => new Promise<void>(resolve => window.setTimeout(resolve));

const placeEdit = ({
  blockKey,
  original,
  replacement,
}: AppliedEdit): BlockTextReplacement | null => {
  const exact = locateBlockText(original, { blockKey }).filter(
    match => match.exact
  );

  return exact.length === 1 ? replaceBlockText(exact[0], replacement) : null;
};

// React has to take in each change of the text before the next: a block's change
// handler builds on the blocks of the last render.
async function undoAll(
  replacements: readonly BlockTextReplacement[]
): Promise<boolean> {
  let undone = true;

  for (const { undo } of replacements.toReversed()) {
    undone = undo() && undone;
    await nextTask();
  }

  return undone;
}

// All edits or none.
async function placeEdits(
  edits: readonly AppliedEdit[]
): Promise<BlockTextReplacement[] | null> {
  const placed: BlockTextReplacement[] = [];

  for (const edit of edits) {
    const replaced = placeEdit(edit);

    if (!replaced) {
      await undoAll(placed);

      return null;
    }

    placed.push(replaced);
    await nextTask();
  }

  return placed;
}

export function useEditorialAgentReview({
  articleId,
  revisionId,
  textVersion = 0,
  hasChanged,
  blockKeys,
  readOnly = false,
  save,
  showText,
  pollInterval = DEFAULT_POLL_INTERVAL_MS,
}: EditorialAgentReviewOptions): EditorialAgentReview {
  const { t } = useTranslation();
  const allowed = useHasPermission(runPermissions) && !!articleId;
  const canAddRules = useHasPermission(rulePermissions);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string>();
  const [arranged, arrange] = useState(nothingArranged);
  const [newRule, setNewRule] = useState<RuleFromFinding | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();
  const [anchors, setAnchors] = useState(emptyAnchors);
  const [chosenRelevance, setMinRelevance] = useState<number>();
  const [changes, setChanges] = useState<ReadonlyMap<string, SuggestionChange>>(
    () => new Map()
  );
  const [showResolved, setShowResolved] = useState(false);
  const [chosenSubAgents, setChosenSubAgents] = useState<readonly string[]>([]);

  const { data, loading, startPolling, stopPolling, refetch } = useQuery(
    LatestEditorialAgentRunDocument,
    { variables: { articleId: articleId ?? '' }, skip: !allowed }
  );
  const startRun = useStartReview();
  const [resolveFinding] = useMutation(ResolveEditorialAgentFindingDocument, {
    onError: onErrorToast,
  });

  const [draftChange] = useMutation(DraftEditorialAgentChangeDocument);
  const [draftRule] = useMutation(DraftEditorialAgentRuleDocument);
  const [stopRun, { loading: stopping }] = useMutation(
    StopEditorialAgentRunDocument
  );

  const run = data?.latestEditorialAgentRun ?? null;
  const running = run?.status === EditorialAgentRunStatus.Running;

  const reviewedOnScreen = !!run && run.articleRevisionId === revisionId;
  const { data: placementData, previousData: previousPlacementData } = useQuery(
    EditorialAgentRunPlacementDocument,
    {
      variables: { runId: run?.id ?? '', revisionId: revisionId ?? '' },
      skip: !run || !revisionId || reviewedOnScreen,
    }
  );
  // Every autosave is a new version. Until its answer is here, the last one
  // stands, so nothing flickers while someone writes.
  const latestPlacement = (placementData ?? previousPlacementData)
    ?.editorialAgentRunPlacement;
  const placement =
    !reviewedOnScreen && latestPlacement?.runId === run?.id ?
      latestPlacement
    : undefined;
  const changedFindingIds = placement?.changedFindingIds;
  const changedFindings = useMemo(
    () => new Set(changedFindingIds),
    [changedFindingIds]
  );

  // A save gives the same blocks new keys; in another version they are others,
  // so the anchors start over.
  const nextAnchors = anchorBlocks(
    anchors,
    run ? `${run.id}/${textVersion}` : undefined,
    blockKeys,
    hasChanged ? null
    : reviewedOnScreen ? 'same'
    : (placementData?.editorialAgentRunPlacement.positions ?? null)
  );

  if (nextAnchors !== anchors) {
    setAnchors(nextAnchors);
  }

  const entries = useMemo(() => findingEntries(run), [run]);
  const filter = useMemo<FindingFilter>(
    () => ({
      minRelevance: chosenRelevance ?? defaultRelevance(running ? [] : entries),
      subAgents: chosenSubAgents,
      showResolved,
    }),
    [chosenRelevance, chosenSubAgents, showResolved, entries, running]
  );
  const shown = useMemo(
    () => filterFindings(entries, filter),
    [entries, filter]
  );
  const summary = useMemo(() => summarizeRun(run, shown), [run, shown]);
  const active = entries.find(({ finding }) => finding.id === activeId);
  // The open comment stays, even when what was done with it hides it from the
  // list; otherwise its card would vanish under the pointer.
  const comments = useMemo(
    () =>
      (active && !shown.includes(active) ? [...shown, active] : shown).map(
        ({ finding }) =>
          commentOf(finding, anchors.anchors, changes.get(finding.id))
      ),
    [active, shown, anchors.anchors, changes]
  );

  useEffect(() => {
    if (!running) {
      return;
    }

    startPolling(pollInterval);

    return () => stopPolling();
  }, [running, pollInterval, startPolling, stopPolling]);

  const watched = useRef<{ id: string; running: boolean } | undefined>(
    undefined
  );

  useEffect(() => {
    const before = watched.current;
    watched.current = run ? { id: run.id, running } : undefined;

    if (
      run?.status === EditorialAgentRunStatus.Stopped ||
      !run ||
      running ||
      open ||
      before?.id !== run.id ||
      !before.running
    ) {
      return;
    }

    enqueueSnackbar(
      t('editorialAgent.review.finished', { count: summary.open }),
      { variant: 'info', autoHideDuration: 8000 }
    );
  }, [run, running, open, summary.open, t]);

  const closeComment = useCallback(() => setActiveId(undefined), []);

  const openedId = useRef<string | undefined>(undefined);

  useEffect(() => {
    openedId.current = activeId;
  }, [activeId]);

  const onScreen = useRef<string | undefined>(undefined);

  useEffect(() => {
    onScreen.current = articleId;

    return () => {
      onScreen.current = undefined;
    };
  }, [articleId]);

  const start = async () => {
    if (!articleId || starting) {
      return;
    }

    closeComment();
    setStarting(true);
    setStartError(undefined);

    try {
      if (hasChanged && !(await save().catch(() => false))) {
        return;
      }

      await startRun(articleId);
    } catch (error) {
      setStartError(reviewErrorText(error, t));
    } finally {
      setStarting(false);
    }
  };

  const stop = async () => {
    if (!run || !running || stopping) {
      return;
    }

    try {
      await stopRun({ variables: { id: run.id } });
    } catch (error) {
      onErrorToast(error);
    }
  };

  const showAll = () => {
    setMinRelevance(0);
    setChosenSubAgents([]);
  };

  const openOverview = () => {
    closeComment();
    setOpen(true);

    if (data?.latestEditorialAgentRun === null) {
      void start();
    } else if (!data && !loading) {
      // The question failed, so there may well be a review. A failed query says
      // so by itself.
      refetch().catch(() => undefined);
    }
  };

  const closeOverview = () => setOpen(false);

  const openFirstComment = () => {
    setOpen(false);
    showText?.();
    setActiveId(arranged[0]?.id ?? shown[0]?.finding.id);
  };

  const stepComment = (by: 1 | -1) => {
    const position = arranged.findIndex(({ id }) => id === activeId);
    const next = (position + by + arranged.length) % arranged.length;

    setActiveId(arranged[next]?.id);
  };

  const resolve = (
    finding: EditorialAgentFindingFragment,
    resolved: boolean
  ) => {
    void resolveFinding({
      variables: { id: finding.id, resolved },
      optimisticResponse: {
        __typename: 'Mutation',
        resolveEditorialAgentFinding: {
          ...finding,
          resolvedAt: resolved ? new Date().toISOString() : null,
        },
      },
    });
  };

  // On to the next open comment, so a review can be worked through in one go.
  const finish = (finding: EditorialAgentFindingFragment) => {
    const position = arranged.findIndex(({ id }) => id === finding.id);
    const next = [
      ...arranged.slice(position + 1),
      ...arranged.slice(0, Math.max(position, 0)),
    ].find(({ id }) =>
      shown.some(entry => entry.finding.id === id && !entry.finding.resolvedAt)
    );

    resolve(finding, true);
    setActiveId(next?.id);
  };

  const setChange = (id: string, change: SuggestionChange | undefined) =>
    setChanges(before => {
      const after = new Map(before);

      if (change) {
        after.set(id, change);
      } else {
        after.delete(id);
      }

      return after;
    });

  const settle = (
    finding: EditorialAgentFindingFragment,
    edits: AppliedEdit[],
    note: string | null,
    takeBack: () => Promise<boolean>
  ) => {
    let undone = false;
    const undo = async () => {
      if (undone) {
        return;
      }

      undone = true;
      setChange(finding.id, undefined);

      if (!(await takeBack())) {
        onWarningToast(t('editorialAgent.review.undoFailed'));

        return;
      }

      if (!note) {
        resolve(finding, false);
      }
    };

    setChange(finding.id, { status: 'applied', edits, note, undo });

    if (!note) {
      resolve(finding, true);
    }

    // The card says so itself, unless someone has moved on meanwhile.
    if (openedId.current !== finding.id) {
      enqueueSnackbar(t('editorialAgent.review.applied'), {
        variant: 'success',
        autoHideDuration: 15000,
        action: { label: t('editorialAgent.review.undo'), onClick: undo },
      });
    }
  };

  const acceptSuggestion = (finding: EditorialAgentFindingFragment) => {
    const { quote, replacement } = finding;

    if (readOnly || !quote || !replacement) {
      return;
    }

    const matches = locate(quote, blockKeyOf(finding, anchors.anchors));
    const exact = matches.filter(match => match.exact);
    const place = exact.length === 1 ? exact[0] : undefined;
    const replaced = place ? replaceBlockText(place, replacement) : null;

    if (!place || !replaced) {
      onWarningToast(
        matches.length ?
          t('editorialAgent.review.acceptByHand')
        : t('editorialAgent.review.placeNotFound')
      );

      return;
    }

    settle(
      finding,
      [
        {
          blockKey: place.block.dataset['blockKey'],
          original: place.text,
          replacement,
        },
      ],
      null,
      () => undoAll([replaced])
    );
  };

  const applySuggestion = async (finding: EditorialAgentFindingFragment) => {
    if (
      readOnly ||
      !finding.suggestion ||
      changes.get(finding.id)?.status === 'drafting'
    ) {
      return;
    }

    const blockKey = blockKeyOf(finding, anchors.anchors);
    const position = blockKey === undefined ? -1 : blockKeys.indexOf(blockKey);

    setChange(finding.id, { status: 'drafting' });

    try {
      const { data: answer } = await draftChange({
        variables: {
          findingId: finding.id,
          blocks: blockKeys.map(key => readBlockText(key)),
          block: position === -1 ? null : position,
        },
      });

      if (onScreen.current !== articleId) {
        setChange(finding.id, undefined);

        return;
      }

      const note = answer?.draftEditorialAgentChange.note ?? null;
      const edits = (answer?.draftEditorialAgentChange.edits ?? []).map(
        ({ block, original, replacement }) => ({
          // Saving gives the blocks new keys; then the wording alone decides.
          blockKey: findBlock(blockKeys[block]) ? blockKeys[block] : undefined,
          original,
          replacement,
        })
      );

      if (!edits.length) {
        setChange(finding.id, { status: 'declined', note });

        return;
      }

      const placed = await placeEdits(edits);

      if (!placed) {
        setChange(finding.id, { status: 'unplaced', edits, note });

        return;
      }

      settle(finding, edits, note, () => undoAll(placed));
    } catch (error) {
      setChange(finding.id, undefined);
      enqueueSnackbar(
        NO_USABLE_ANSWER.test(humanizeError(error)) ?
          t('editorialAgent.review.applyFailed')
        : reviewErrorText(error, t),
        { variant: 'error', autoHideDuration: 8000 }
      );
    }
  };

  const ignoreFinding = (finding: EditorialAgentFindingFragment) => {
    const rule: RuleFromFinding = { finding, draft: { status: 'drafting' } };
    // The answer may come after the drawer was closed or opened anew.
    const settleDraft = (draft: RuleDraft) =>
      setNewRule(current => (current === rule ? { finding, draft } : current));

    setNewRule(rule);
    void draftRule({ variables: { findingId: finding.id } }).then(
      ({ data: answer }) =>
        settleDraft(
          answer ?
            { status: 'drafted', text: answer.draftEditorialAgentRule }
          : { status: 'failed' }
        ),
      () => settleDraft({ status: 'failed' })
    );
  };

  const closeRule = useCallback(() => setNewRule(null), []);

  return {
    allowed,
    open,
    loading,
    run,
    summary,
    entries,
    shown,
    filter,
    running,
    starting,
    stopping,
    changedFindings,
    muchIsNew: (placement?.newTextShare ?? 0) >= MUCH_NEW_TEXT,
    hasChanged,
    startError,
    anchors: anchors.anchors,
    comments,
    arranged,
    arrange,
    active,
    canAccept: !readOnly,
    canAddRules,
    newRule,
    setMinRelevance,
    setSubAgents: setChosenSubAgents,
    setShowResolved,
    showAll,
    openOverview,
    closeOverview,
    openComment: setActiveId,
    openFirstComment,
    stepComment,
    closeComment,
    start,
    stop,
    resolve,
    finish,
    acceptSuggestion,
    changes,
    applySuggestion,
    ignoreFinding,
    closeRule,
  };
}
