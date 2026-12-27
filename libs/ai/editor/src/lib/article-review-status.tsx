import { useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { type ChipProps, Chip, Tooltip, Typography } from '@mui/material';
import {
  type EditorialAgentReviewStatesQuery,
  EditorialAgentReviewStatesDocument,
  EditorialAgentRunStatus,
  StopEditorialAgentRunDocument,
} from '@wepublish/editor/api';
import { CanRunEditorialAgent } from '@wepublish/permissions';
import {
  enqueueSnackbar,
  IconButton,
  IconButtonTooltip,
  useHasPermission,
} from '@wepublish/ui/editor';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdPlayArrow, MdRefresh, MdStop } from 'react-icons/md';

import {
  type RunSummary,
  defaultRelevance,
  filterFindings,
  findingEntries,
  summarizeRun,
} from './review';
import { reviewErrorText, useStartReview } from './start-review';

export type ArticleReview =
  EditorialAgentReviewStatesQuery['latestEditorialAgentRuns'][number];

export type ArticleReviewStates = {
  allowed: boolean;
  /** Nothing is known yet, or it could not be read. */
  loading: boolean;
  runOf: (articleId: string) => ArticleReview | undefined;
  start: (articleId: string) => Promise<void>;
  stop: (runId: string) => Promise<void>;
};

const runPermissions = [CanRunEditorialAgent.id];

const DEFAULT_POLL_INTERVAL_MS = 5000;

export function useArticleReviewStates(
  articleIds: string[],
  { pollInterval = DEFAULT_POLL_INTERVAL_MS }: { pollInterval?: number } = {}
): ArticleReviewStates {
  const allowed = useHasPermission(runPermissions);
  const { t } = useTranslation();
  const startRun = useStartReview();
  const [stopRun] = useMutation(StopEditorialAgentRunDocument);
  const { data, refetch, startPolling, stopPolling } = useQuery(
    EditorialAgentReviewStatesDocument,
    {
      variables: { articleIds },
      skip: !allowed || !articleIds.length,
      // Someone may just have come back from working through a review.
      fetchPolicy: 'cache-and-network',
    }
  );
  const runs = useMemo(
    () =>
      new Map(
        (data?.latestEditorialAgentRuns ?? []).map(run => [run.articleId, run])
      ),
    [data]
  );
  const anyRunning = [...runs.values()].some(
    ({ status }) => status === EditorialAgentRunStatus.Running
  );

  useEffect(() => {
    if (!anyRunning) {
      return;
    }

    startPolling(pollInterval);

    return () => stopPolling();
  }, [anyRunning, pollInterval, startPolling, stopPolling]);

  const reportErrors = async (change: () => Promise<unknown>) => {
    try {
      await change();
    } catch (error) {
      enqueueSnackbar(reviewErrorText(error, t), {
        variant: 'error',
        autoHideDuration: 8000,
      });
    }
  };

  return {
    allowed,
    loading: !data,
    runOf: articleId => runs.get(articleId),
    start: articleId =>
      reportErrors(async () => {
        await startRun(articleId);
        await refetch();
      }),
    stop: runId => reportErrors(() => stopRun({ variables: { id: runId } })),
  };
}

// Counted like the badge on the «Redigieren» button before anyone moves the
// filter, so that the list and the article name the same number.
function openFindings(run: ArticleReview): RunSummary {
  const entries = findingEntries(run);

  return summarizeRun(
    run,
    filterFindings(entries, {
      minRelevance: defaultRelevance(entries),
      subAgents: [],
      showResolved: false,
    })
  );
}

const messageOf = (
  status: EditorialAgentRunStatus,
  open: number,
  tone: RunSummary['tone']
): { text: string; color: ChipProps['color'] } => {
  switch (status) {
    case EditorialAgentRunStatus.Running:
      return { text: 'editorialAgent.status.running', color: 'default' };
    case EditorialAgentRunStatus.Failed:
      return { text: 'editorialAgent.status.failed', color: 'error' };
    default:
      if (open) {
        return { text: 'editorialAgent.review.openCount', color: tone };
      }

      return status === EditorialAgentRunStatus.Stopped ?
          { text: 'editorialAgent.status.stopped', color: 'default' }
        : { text: 'editorialAgent.status.done', color: 'success' };
  }
};

type ReviewProps = {
  run: ArticleReview | undefined;
};

function Status({ run }: ReviewProps) {
  const { t, i18n } = useTranslation();

  if (!run) {
    return (
      <Typography
        variant="body2"
        component="span"
        sx={{ color: 'text.secondary' }}
      >
        {t('editorialAgent.status.never')}
      </Typography>
    );
  }

  const { open, tone } = openFindings(run);
  const { text, color } = messageOf(run.status, open, tone);
  const date = new Intl.DateTimeFormat(i18n.language || undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(run.createdAt));

  return (
    <Tooltip
      describeChild
      title={t('editorialAgent.review.reviewedAt', { date })}
    >
      <Chip
        size="small"
        variant="outlined"
        color={color}
        label={t(text, { count: open })}
      />
    </Tooltip>
  );
}

const Cell = styled('div')`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(0.5)};
`;

export type ArticleReviewStatusProps = {
  articleId: string;
  title: string;
  reviews: ArticleReviewStates;
};

export function ArticleReviewStatus({
  articleId,
  title,
  reviews: { loading, runOf, start, stop },
}: ArticleReviewStatusProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  if (loading) {
    return null;
  }

  const run = runOf(articleId);
  const running = run?.status === EditorialAgentRunStatus.Running;
  const caption =
    running ? t('editorialAgent.review.stop')
    : run ? t('editorialAgent.review.restart')
    : t('editorialAgent.review.start');

  const onClick = async () => {
    // Not `disabled` meanwhile: that would take the focus off the button.
    if (busy) {
      return;
    }

    setBusy(true);
    await (running ? stop(run.id) : start(articleId));
    setBusy(false);
  };

  return (
    <Cell>
      <Status run={run} />

      <IconButtonTooltip caption={caption}>
        <IconButton
          size="small"
          aria-label={`${caption}: ${title}`}
          aria-disabled={busy}
          onClick={onClick}
        >
          {running ?
            <MdStop />
          : run ?
            <MdRefresh />
          : <MdPlayArrow />}
        </IconButton>
      </IconButtonTooltip>
    </Cell>
  );
}
