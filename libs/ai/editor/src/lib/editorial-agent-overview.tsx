import styled from '@emotion/styled';
import {
  Alert,
  Button,
  Collapse,
  Divider,
  LinearProgress,
  Link,
  Popover,
  Tooltip,
  Typography,
} from '@mui/material';
import { EditorialAgentRunStatus } from '@wepublish/editor/api';
import { CanGetAISettings } from '@wepublish/permissions';
import {
  IconButton,
  IconButtonTooltip,
  useHasPermission,
} from '@wepublish/ui/editor';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MdClose,
  MdExpandLess,
  MdExpandMore,
  MdRateReview,
  MdStop,
} from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import {
  type FindingFilterControlsProps,
  FindingFilterControls,
} from './finding-filter';
import {
  type Opinion,
  type RunFailure,
  failuresOf,
  isResolved,
  opinionsOf,
} from './review';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export const OverviewWrapper = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(2)};
  width: min(560px, calc(100vw - 32px));
  padding: ${({ theme }) => theme.spacing(2, 2.5, 2.5)};
`;

export const OverviewHeader = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1)};

  > button {
    flex-shrink: 0;
    white-space: nowrap;
  }
`;

export const OverviewTitle = styled.div`
  flex: 1 1 auto;
  min-width: 0;
`;

export const OverviewFeedback = styled.section`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1)};
`;

export const OverviewOpinions = styled.dl`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  margin: 0;
  padding: ${({ theme }) => theme.spacing(1, 0, 0, 2)};
  border-left: 2px solid ${({ theme }) => theme.vars.palette.divider};

  dt {
    font-weight: 600;
  }

  dt span {
    font-weight: 400;
    color: ${({ theme }) => theme.vars.palette.text.secondary};
  }

  dd {
    margin: 0;
  }
`;

const aiSettingPermissions = [CanGetAISettings.id];

function FailureAlert({
  failure: { error, subAgents, keyRejected },
}: {
  failure: RunFailure;
}) {
  const { t } = useTranslation();
  const canOpenIntegrations = useHasPermission(aiSettingPermissions);

  return (
    <Alert severity="error">
      <div>
        {keyRejected ?
          t('editorialAgent.review.keyRejected')
        : t('editorialAgent.review.subAgentFailed', {
            count: subAgents.length,
            names: subAgents.join(', '),
          })
        }
      </div>

      {error && <Typography variant="caption">{error}</Typography>}

      {keyRejected && canOpenIntegrations && (
        <div>
          <Link
            component={RouterLink}
            to="/integrations/ai"
          >
            {t('editorialAgent.review.openIntegrations')}
          </Link>
        </div>
      )}
    </Alert>
  );
}

function Feedback({
  summary,
  stopped,
  opinions,
}: {
  summary: string | null | undefined;
  stopped: boolean;
  opinions: readonly Opinion[];
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const detailsId = useId();
  const [chosen, setChosen] = useState<boolean>();
  const detailed = chosen ?? !summary;

  return (
    <OverviewFeedback aria-labelledby={titleId}>
      <Typography
        id={titleId}
        variant="subtitle1"
        component="h3"
        sx={{ fontWeight: 600 }}
      >
        {t('editorialAgent.review.feedback')}
      </Typography>

      <Typography
        variant="body2"
        sx={summary ? undefined : { color: 'text.secondary' }}
      >
        {summary ||
          (stopped ?
            t('editorialAgent.review.stoppedFeedback')
          : t('editorialAgent.review.noFeedback'))}
      </Typography>

      {opinions.length > 0 && (
        <>
          <div>
            <Button
              size="small"
              variant="text"
              aria-expanded={detailed}
              aria-controls={detailsId}
              endIcon={detailed ? <MdExpandLess /> : <MdExpandMore />}
              onClick={() => setChosen(!detailed)}
            >
              {t('editorialAgent.review.inDepth')}
            </Button>
          </div>

          <Collapse
            id={detailsId}
            in={detailed}
            unmountOnExit
          >
            <OverviewOpinions>
              {opinions.map(({ id, name, summary: opinion, open }) => (
                <div key={id}>
                  <Typography
                    variant="body2"
                    component="dt"
                  >
                    {name}{' '}
                    {open > 0 && (
                      <span>
                        {t('editorialAgent.review.openCount', { count: open })}
                      </span>
                    )}
                  </Typography>

                  {opinion && (
                    <Typography
                      variant="body2"
                      component="dd"
                    >
                      {opinion}
                    </Typography>
                  )}
                </div>
              ))}
            </OverviewOpinions>
          </Collapse>
        </>
      )}
    </OverviewFeedback>
  );
}

export type EditorialAgentOverviewProps = {
  anchor: HTMLElement | null;
  review: FindingFilterControlsProps['review'] &
    Pick<
      EditorialAgentReview,
      | 'open'
      | 'loading'
      | 'summary'
      | 'running'
      | 'starting'
      | 'stopping'
      | 'muchIsNew'
      | 'hasChanged'
      | 'startError'
      | 'closeOverview'
      | 'openFirstComment'
      | 'start'
      | 'stop'
    >;
};

export function EditorialAgentOverview({
  anchor,
  review,
}: EditorialAgentOverviewProps) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const progressId = useId();
  const {
    open,
    loading,
    run,
    summary,
    entries,
    shown,
    running,
    starting,
    stopping,
    muchIsNew,
    hasChanged,
    startError,
    closeOverview,
    openFirstComment,
    start,
    stop,
  } = review;
  const busy = running || starting;
  const waiting = loading && !run;
  const summingUp = running && summary.finished === summary.subAgents;
  const answered =
    !!run && !running && summary.failed + summary.stopped < summary.subAgents;
  const stopped = run?.status === EditorialAgentRunStatus.Stopped;
  const shownDate = stopped ? run.finishedAt : run?.createdAt;
  const reviewedAt =
    shownDate ?
      new Intl.DateTimeFormat(i18n.language || undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(shownDate))
    : undefined;

  return (
    <Popover
      open={open && !!anchor}
      anchorEl={anchor}
      onClose={closeOverview}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{
        paper: {
          role: 'dialog',
          'aria-labelledby': titleId,
          sx: { marginTop: 1 },
        },
      }}
    >
      <OverviewWrapper>
        <OverviewHeader>
          <OverviewTitle>
            <Typography
              id={titleId}
              variant="h6"
              component="h2"
            >
              {t('editorialAgent.title')}
            </Typography>

            <Typography
              variant="body2"
              sx={{ color: 'text.secondary' }}
            >
              {running ?
                <span id={progressId}>
                  {summingUp ?
                    t('editorialAgent.review.summingUp')
                  : t('editorialAgent.review.progress', {
                      finished: summary.finished,
                      total: summary.subAgents,
                    })
                  }
                </span>
              : stopped ?
                t('editorialAgent.review.stoppedAt', {
                  date: reviewedAt,
                  finished: summary.finished,
                  total: summary.subAgents,
                })
              : reviewedAt ?
                t('editorialAgent.review.reviewedAt', { date: reviewedAt })
              : waiting ?
                t('editorialAgent.review.loading')
              : t('editorialAgent.review.empty')}
            </Typography>
          </OverviewTitle>

          {running ?
            <Button
              size="small"
              variant="outlined"
              startIcon={<MdStop />}
              disabled={stopping}
              onClick={() => stop()}
            >
              {stopping ?
                t('editorialAgent.review.stopping')
              : t('editorialAgent.review.stop')}
            </Button>
          : <Tooltip
              describeChild
              title={
                hasChanged && !busy && !waiting ?
                  t('editorialAgent.review.savesFirst')
                : ''
              }
            >
              <Button
                size="small"
                variant="outlined"
                startIcon={<MdRateReview />}
                disabled={busy || waiting}
                onClick={() => start()}
              >
                {busy ?
                  t('editorialAgent.review.running')
                : run ?
                  t('editorialAgent.review.restart')
                : t('editorialAgent.review.start')}
              </Button>
            </Tooltip>
          }

          <IconButtonTooltip caption={t('close')}>
            <IconButton
              size="small"
              aria-label={t('close')}
              onClick={closeOverview}
            >
              <MdClose />
            </IconButton>
          </IconButtonTooltip>
        </OverviewHeader>

        {running && (
          <LinearProgress
            variant={summingUp ? 'indeterminate' : 'determinate'}
            aria-labelledby={progressId}
            value={
              summary.subAgents ?
                Math.round((summary.finished / summary.subAgents) * 100)
              : 0
            }
          />
        )}

        {startError && <Alert severity="error">{startError}</Alert>}

        {failuresOf(run).map(failure => (
          <FailureAlert
            key={failure.error}
            failure={failure}
          />
        ))}

        {answered && (
          <Feedback
            key={run.id}
            summary={run.summary}
            stopped={stopped}
            opinions={opinionsOf(run)}
          />
        )}

        {run && !busy && muchIsNew && (
          <Typography
            variant="body2"
            sx={{ color: 'text.secondary' }}
          >
            {t('editorialAgent.review.muchIsNew')}
          </Typography>
        )}

        {entries.length > 0 && (
          <>
            <Divider />
            <FindingFilterControls review={review} />
          </>
        )}

        {answered && !shown.length && (
          <Typography
            variant="body2"
            sx={{ color: 'text.secondary' }}
          >
            {!entries.length ?
              t('editorialAgent.review.noFindings')
            : entries.every(isResolved) ?
              t('editorialAgent.review.allResolved')
            : t('editorialAgent.review.nothingShown')}
          </Typography>
        )}

        {shown.length > 0 && (
          <Button
            variant="contained"
            onClick={openFirstComment}
          >
            {t('editorialAgent.review.walkThrough')}
          </Button>
        )}
      </OverviewWrapper>
    </Popover>
  );
}
