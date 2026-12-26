import { useMutation, useQuery } from '@apollo/client/react';
import {
  type EditorialAgentFindingFragment,
  type EditorialAgentRunFragment,
  DraftEditorialAgentChangeDocument,
  EditorialAgentRunStatus,
  LatestEditorialAgentRunDocument,
  ResolveEditorialAgentFindingDocument,
  StartEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import { useMediaQuery } from '@mui/material';
import {
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import {
  type BlockTextHighlightTarget,
  type BlockTextMatch,
  type BlockTextReplacement,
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
  type BlockFindings,
  type FindingEntry,
  type FindingFilter,
  type RunSummary,
  type SuggestionChange,
  anchorBlocks,
  blockFindings,
  blockKeyOf,
  defaultRelevance,
  emptyAnchors,
  filterFindings,
  findingEntries,
  summarizeRun,
  toneOf,
} from './review';

const runPermissions = [CanRunEditorialAgent.id];
const rulePermissions = [CanUpdateEditorialAgent.id];

const DEFAULT_POLL_INTERVAL_MS = 2500;
const HIGHLIGHT_FADES_AFTER_MS = 10000;

export const DOCKED_PANEL_QUERY = '(min-width: 1700px)';

const NO_PROVIDER =
  /No AI integration is configured|missing its API key or model/;
const NO_TEXT = /has no text to review/;
const NO_USABLE_ANSWER = /expected JSON/;

export type EditorialAgentReviewOptions = {
  articleId: string | undefined;
  revisionId: string | undefined;
  hasChanged: boolean;
  blockKeys: readonly string[];
  readOnly?: boolean;
  save: () => Promise<boolean>;
  pollInterval?: number;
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
  stale: boolean;
  hasChanged: boolean;
  startError: string | undefined;
  anchors: readonly (string | undefined)[];
  blocks: ReadonlyMap<string, BlockFindings>;
  docked: boolean;
  highlight: BlockTextHighlightTarget | null;
  activeFindingId: string | undefined;
  canAccept: boolean;
  canAddRules: boolean;
  ruleFinding: EditorialAgentFindingFragment | null;
  setMinRelevance: (minRelevance: number) => void;
  setSubAgents: (names: readonly string[]) => void;
  setShowResolved: (showResolved: boolean) => void;
  showAll: () => void;
  openPanel: () => void;
  closePanel: () => void;
  start: () => Promise<void>;
  resolve: (finding: EditorialAgentFindingFragment, resolved: boolean) => void;
  showFinding: (finding: EditorialAgentFindingFragment) => void;
  acceptSuggestion: (finding: EditorialAgentFindingFragment) => void;
  changes: ReadonlyMap<string, SuggestionChange>;
  applySuggestion: (finding: EditorialAgentFindingFragment) => Promise<void>;
  ignoreFinding: (finding: EditorialAgentFindingFragment) => void;
  closeRule: () => void;
};

type Place = Omit<BlockTextHighlightTarget, 'id'>;

const onErrorToast = (error: unknown) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

const onWarningToast = (message: string) => {
  enqueueSnackbar(message, { variant: 'warning', autoHideDuration: 8000 });
};

function locate(
  quote: string,
  blockKey: string | undefined
): { matches: BlockTextMatch[]; blockKey: string | undefined } {
  const inBlock =
    blockKey === undefined ? [] : locateBlockText(quote, { blockKey });

  return inBlock.length ?
      { matches: inBlock, blockKey }
    : { matches: locateBlockText(quote), blockKey: undefined };
}

const nextTask = () => new Promise<void>(resolve => window.setTimeout(resolve));

type PlacedEdit = {
  blockKey: string | undefined;
  original: string;
  replacement: string;
};

const placeEdit = ({
  blockKey,
  original,
  replacement,
}: PlacedEdit): BlockTextReplacement | null => {
  const exact = locateBlockText(original, { blockKey }).filter(
    match => match.exact
  );

  return exact.length === 1 ? replaceBlockText(exact[0], replacement) : null;
};

const undoAll = (replacements: readonly BlockTextReplacement[]) =>
  replacements.reduceRight((undone, { undo }) => undo() && undone, true);

// All edits or none. React has to take in each one before the next: a block's
// change handler builds on the blocks of the last render.
async function placeEdits(
  edits: readonly PlacedEdit[]
): Promise<BlockTextReplacement[] | null> {
  const placed: BlockTextReplacement[] = [];

  for (const edit of edits) {
    const replaced = placeEdit(edit);

    if (!replaced) {
      undoAll(placed);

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
  hasChanged,
  blockKeys,
  readOnly = false,
  save,
  pollInterval = DEFAULT_POLL_INTERVAL_MS,
}: EditorialAgentReviewOptions): EditorialAgentReview {
  const { t } = useTranslation();
  const allowed = useHasPermission(runPermissions) && !!articleId;
  const canAddRules = useHasPermission(rulePermissions);
  const docked = useMediaQuery(DOCKED_PANEL_QUERY);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<BlockTextHighlightTarget | null>(
    null
  );
  const [activeFindingId, setActiveFindingId] = useState<string>();
  const [ruleFinding, setRuleFinding] =
    useState<EditorialAgentFindingFragment | null>(null);
  const pointed = useRef(0);
  const fading = useRef<number | undefined>(undefined);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();
  const [anchors, setAnchors] = useState(emptyAnchors);
  const [editedRunId, setEditedRunId] = useState<string>();
  const [chosenRelevance, setMinRelevance] = useState<number>();
  const [changes, setChanges] = useState<ReadonlyMap<string, SuggestionChange>>(
    () => new Map()
  );
  const [showResolved, setShowResolved] = useState(false);
  const [chosenSubAgents, setChosenSubAgents] = useState<readonly string[]>([]);

  const { data, loading, startPolling, stopPolling } = useQuery(
    LatestEditorialAgentRunDocument,
    { variables: { articleId: articleId ?? '' }, skip: !allowed }
  );
  const [startRun] = useMutation(StartEditorialAgentRunDocument);
  const [resolveFinding] = useMutation(ResolveEditorialAgentFindingDocument, {
    onError: onErrorToast,
  });

  const [draftChange] = useMutation(DraftEditorialAgentChangeDocument);

  const run = data?.latestEditorialAgentRun ?? null;
  const running = run?.status === EditorialAgentRunStatus.Running;

  const nextAnchors = anchorBlocks(
    anchors,
    run?.id,
    blockKeys,
    !!run && !!revisionId && run.articleRevisionId === revisionId && !hasChanged
  );

  if (nextAnchors !== anchors) {
    setAnchors(nextAnchors);
  }

  const anchored =
    !!run && anchors.runId === run.id && anchors.anchors.length > 0;

  if (run && anchored && hasChanged && editedRunId !== run.id) {
    setEditedRunId(run.id);
  }

  const stale = !!run && (!anchored || editedRunId === run.id);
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
  const blocks = useMemo(
    () => blockFindings(shown, anchors.anchors),
    [shown, anchors.anchors]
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

    if (!run || running || open || before?.id !== run.id || !before.running) {
      return;
    }

    enqueueSnackbar(
      t('editorialAgent.review.finished', { count: summary.open }),
      { variant: 'info', autoHideDuration: 8000 }
    );
  }, [run, running, open, summary.open, t]);

  const letGo = useCallback(() => {
    window.clearTimeout(fading.current);
    setHighlight(null);
    setActiveFindingId(undefined);
  }, []);

  useEffect(() => () => window.clearTimeout(fading.current), []);

  const onScreen = useRef<string | undefined>(undefined);

  useEffect(() => {
    onScreen.current = articleId;

    return () => {
      onScreen.current = undefined;
    };
  }, [articleId]);

  useEffect(() => {
    if (!highlight) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        letGo();
      }
    };

    document.addEventListener('keydown', onKeyDown);

    return () => document.removeEventListener('keydown', onKeyDown);
  }, [highlight, letGo]);

  const point = (
    place: Place,
    findingId: string | undefined,
    fades: boolean
  ) => {
    pointed.current += 1;
    window.clearTimeout(fading.current);
    setHighlight({ ...place, id: `${findingId ?? 'text'}:${pointed.current}` });
    setActiveFindingId(findingId);

    if (fades) {
      fading.current = window.setTimeout(
        () => setHighlight(null),
        HIGHLIGHT_FADES_AFTER_MS
      );
    }
  };

  const start = async () => {
    if (!articleId || starting) {
      return;
    }

    letGo();
    setStarting(true);
    setStartError(undefined);

    try {
      if (hasChanged && !(await save().catch(() => false))) {
        return;
      }

      await startRun({
        variables: { articleId },
        update: (cache, { data: started }) => {
          if (started) {
            cache.writeQuery({
              query: LatestEditorialAgentRunDocument,
              variables: { articleId },
              data: {
                __typename: 'Query',
                latestEditorialAgentRun: started.startEditorialAgentRun,
              },
            });
          }
        },
      });
    } catch (error) {
      const message = humanizeError(error);

      setStartError(
        NO_PROVIDER.test(message) ? t('editorialAgent.review.noProvider')
        : NO_TEXT.test(message) ? t('editorialAgent.review.noText')
        : message
      );
    } finally {
      setStarting(false);
    }
  };

  const showAll = () => {
    setMinRelevance(0);
    setChosenSubAgents([]);
  };

  const openPanel = () => {
    setOpen(true);

    if (!run && !loading) {
      void start();
    }
  };

  const closePanel = () => {
    setOpen(false);

    if (docked) {
      letGo();
    }
  };

  const resolve = (
    finding: EditorialAgentFindingFragment,
    resolved: boolean
  ) => {
    if (resolved && activeFindingId === finding.id) {
      letGo();
    }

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

  const placeOf = (finding: EditorialAgentFindingFragment): Place | null => {
    const tone = toneOf(finding.severity);
    const blockKey = blockKeyOf(finding, anchors.anchors);

    if (finding.quote) {
      const found = locate(finding.quote, blockKey);

      if (found.matches.length) {
        return { tone, text: finding.quote, blockKey: found.blockKey };
      }
    }

    return blockKey !== undefined && findBlock(blockKey) ?
        { tone, text: null, blockKey }
      : null;
  };

  const showFinding = (finding: EditorialAgentFindingFragment) => {
    const place = placeOf(finding);

    if (!place) {
      enqueueSnackbar(t('editorialAgent.review.placeNotFound'), {
        variant: 'info',
        autoHideDuration: 8000,
      });

      return;
    }

    point(place, finding.id, !docked);

    if (!docked) {
      setOpen(false);
    }
  };

  const acceptSuggestion = (finding: EditorialAgentFindingFragment) => {
    const { quote, replacement } = finding;

    if (readOnly || !quote || !replacement) {
      return;
    }

    const found = locate(quote, blockKeyOf(finding, anchors.anchors));
    const exact = found.matches.filter(match => match.exact);
    const place = exact.length === 1 ? exact[0] : undefined;
    const replaced = place ? replaceBlockText(place, replacement) : null;

    if (!place || !replaced) {
      if (found.matches.length) {
        onWarningToast(t('editorialAgent.review.acceptByHand'));
        showFinding(finding);
      } else {
        onWarningToast(t('editorialAgent.review.placeNotFound'));
      }

      return;
    }

    resolve(finding, true);
    point(
      {
        tone: 'success',
        text: replacement,
        blockKey: place.block.dataset['blockKey'],
      },
      undefined,
      true
    );
    enqueueSnackbar(t('editorialAgent.review.accepted'), {
      variant: 'success',
      autoHideDuration: 8000,
      action: {
        label: t('editorialAgent.review.undo'),
        onClick: () => {
          if (!replaced.undo()) {
            onWarningToast(t('editorialAgent.review.undoFailed'));

            return;
          }

          letGo();
          resolve(finding, false);
        },
      },
    });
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

      let undone = false;
      const undo = () => {
        if (undone) {
          return;
        }

        undone = true;
        letGo();
        setChange(finding.id, undefined);

        if (!undoAll(placed)) {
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

      point(
        {
          tone: 'success',
          text: edits[0].replacement || null,
          blockKey: edits[0].blockKey,
        },
        undefined,
        true
      );
      enqueueSnackbar(t('editorialAgent.review.applied'), {
        variant: 'success',
        autoHideDuration: 15000,
        action: { label: t('editorialAgent.review.undo'), onClick: undo },
      });
    } catch (error) {
      const message = humanizeError(error);

      setChange(finding.id, undefined);
      enqueueSnackbar(
        NO_USABLE_ANSWER.test(message) ? t('editorialAgent.review.applyFailed')
        : NO_PROVIDER.test(message) ? t('editorialAgent.review.noProvider')
        : message,
        { variant: 'error', autoHideDuration: 8000 }
      );
    }
  };

  const ignoreFinding = (finding: EditorialAgentFindingFragment) =>
    setRuleFinding(finding);

  const closeRule = useCallback(() => setRuleFinding(null), []);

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
    stale,
    hasChanged,
    startError,
    anchors: anchors.anchors,
    blocks,
    docked,
    highlight,
    activeFindingId,
    canAccept: !readOnly,
    canAddRules,
    ruleFinding,
    setMinRelevance,
    setSubAgents: setChosenSubAgents,
    setShowResolved,
    showAll,
    openPanel,
    closePanel,
    start,
    resolve,
    showFinding,
    acceptSuggestion,
    changes,
    applySuggestion,
    ignoreFinding,
    closeRule,
  };
}
