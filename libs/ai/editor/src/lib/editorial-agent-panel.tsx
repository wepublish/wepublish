import styled from '@emotion/styled';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Button,
  Drawer,
  LinearProgress,
  Link,
  Typography,
} from '@mui/material';
import type { EditorialAgentRunFragment } from '@wepublish/editor/api';
import { CanGetAISettings } from '@wepublish/permissions';
import {
  DRAWER_WIDTHS,
  DrawerBody,
  DrawerHeader,
  DrawerTitle,
  IconButton,
  IconButtonTooltip,
  useHasPermission,
} from '@wepublish/ui/editor';
import { Fragment, useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MdClose, MdExpandMore, MdRateReview } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import { EditorialAgentRuleFromFindingDrawer } from './editorial-agent-rule-drawer';
import { FindingCard } from './finding-card';
import { FindingFilterControls } from './finding-filter';
import { isResolved, type RunFailure, failuresOf } from './review';
import type { EditorialAgentReview } from './use-editorial-agent-review';

export const DOCKED_PANEL_WIDTH = 440;

const DOCKED_PANEL_WIDTH_VARIABLE = '--wep-docked-panel-width';

export const ReviewPanelBody = styled(DrawerBody)`
  display: grid;
  align-content: start;
  gap: ${({ theme }) => theme.spacing(3)};
`;

export const ReviewPanelStatus = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
`;

export const ReviewPanelStatusRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing(2)};
`;

export const ReviewPanelSection = styled.section`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
`;

export const ReviewPanelFeedback = styled(ReviewPanelSection)`
  padding: ${({ theme }) => theme.spacing(2)};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background-color: rgba(
    ${({ theme }) => theme.vars.palette.primary.mainChannel} / 0.08
  );
`;

export const ReviewPanelOpinions = styled.dl`
  display: grid;
  gap: ${({ theme }) => theme.spacing(0.5)};
  margin: 0;

  dt {
    font-weight: 600;
  }

  dd {
    margin: 0 0 ${({ theme }) => theme.spacing(1)};
    color: ${({ theme }) => theme.vars.palette.text.secondary};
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

function Feedback({ text }: { text: string | null | undefined }) {
  const { t } = useTranslation();
  const titleId = useId();

  if (!text) {
    return (
      <Typography
        variant="body2"
        sx={{ color: 'text.secondary' }}
      >
        {t('editorialAgent.review.noFeedback')}
      </Typography>
    );
  }

  return (
    <ReviewPanelFeedback aria-labelledby={titleId}>
      <Typography
        id={titleId}
        variant="subtitle1"
        component="h3"
        sx={{ fontWeight: 600 }}
      >
        {t('editorialAgent.review.feedback')}
      </Typography>

      <Typography variant="body2">{text}</Typography>
    </ReviewPanelFeedback>
  );
}

function Opinions({ run }: { run: EditorialAgentRunFragment }) {
  const { t } = useTranslation();
  const titleId = useId();
  const opinions = run.subAgentRuns.filter(({ summary }) => summary);

  if (!opinions.length) {
    return null;
  }

  return (
    <Accordion
      disableGutters
      variant="outlined"
      slotProps={{ region: { 'aria-labelledby': titleId } }}
    >
      <AccordionSummary
        id={titleId}
        expandIcon={<MdExpandMore />}
      >
        <Typography variant="body2">
          {t('editorialAgent.review.opinions')}
        </Typography>
      </AccordionSummary>

      <AccordionDetails>
        <ReviewPanelOpinions>
          {opinions.map(({ id, name, summary }) => (
            <Fragment key={id}>
              <dt>{name}</dt>
              <dd>{summary}</dd>
            </Fragment>
          ))}
        </ReviewPanelOpinions>
      </AccordionDetails>
    </Accordion>
  );
}

export type EditorialAgentPanelProps = {
  review: EditorialAgentReview;
};

export function EditorialAgentPanel({ review }: EditorialAgentPanelProps) {
  const { t, i18n } = useTranslation();
  const progressId = useId();
  const {
    open,
    docked,
    loading,
    run,
    summary,
    entries,
    shown,
    running,
    starting,
    stale,
    hasChanged,
    startError,
    closePanel,
    start,
  } = review;
  const busy = running || starting;
  const waiting = loading && !run;
  const summingUp = running && summary.finished === summary.subAgents;
  const answered = summary.failed < summary.subAgents;
  const reviewedAt =
    run ?
      new Intl.DateTimeFormat(i18n.language || undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(run.createdAt))
    : undefined;

  useEffect(() => {
    if (!docked || !open) {
      return;
    }

    const root = document.documentElement;

    root.style.setProperty(
      DOCKED_PANEL_WIDTH_VARIABLE,
      `${DOCKED_PANEL_WIDTH}px`
    );

    return () => {
      root.style.removeProperty(DOCKED_PANEL_WIDTH_VARIABLE);
    };
  }, [docked, open]);

  return (
    <>
      <Drawer
        anchor="right"
        variant={docked ? 'persistent' : 'temporary'}
        open={open}
        onClose={closePanel}
        slotProps={{
          paper:
            docked ?
              {
                component: 'aside',
                'aria-label': t('editorialAgent.title'),
                sx: { width: DOCKED_PANEL_WIDTH, maxWidth: '100vw' },
              }
            : { sx: { width: DRAWER_WIDTHS.sm, maxWidth: '100vw' } },
        }}
      >
        <DrawerHeader>
          <DrawerTitle>{t('editorialAgent.title')}</DrawerTitle>

          <IconButtonTooltip caption={t('close')}>
            <IconButton
              size="small"
              aria-label={t('close')}
              onClick={closePanel}
            >
              <MdClose />
            </IconButton>
          </IconButtonTooltip>
        </DrawerHeader>

        <ReviewPanelBody>
          <ReviewPanelStatus>
            <ReviewPanelStatusRow>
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
                : reviewedAt ?
                  t('editorialAgent.review.reviewedAt', { date: reviewedAt })
                : waiting ?
                  t('editorialAgent.review.loading')
                : t('editorialAgent.review.empty')}
              </Typography>

              <Button
                variant="contained"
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
            </ReviewPanelStatusRow>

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

            {!busy && hasChanged && (
              <Alert severity="info">
                {t('editorialAgent.review.savesFirst')}
              </Alert>
            )}

            {run && !running && stale && (
              <Alert severity="warning">
                {t('editorialAgent.review.stale')}
              </Alert>
            )}
          </ReviewPanelStatus>

          {run && !running && answered && <Feedback text={run.summary} />}

          {failuresOf(run).map(failure => (
            <FailureAlert
              key={failure.error}
              failure={failure}
            />
          ))}

          {entries.length > 0 && <FindingFilterControls review={review} />}

          {run && !running && answered && !shown.length && (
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
            <ReviewPanelSection>
              {shown.map(({ subAgent, finding }) => (
                <FindingCard
                  key={finding.id}
                  finding={finding}
                  subAgent={subAgent}
                  review={review}
                />
              ))}
            </ReviewPanelSection>
          )}

          {run && <Opinions run={run} />}

          <Typography
            variant="caption"
            sx={{ color: 'text.secondary' }}
          >
            {t('editorialAgent.review.disclaimer')}
          </Typography>
        </ReviewPanelBody>
      </Drawer>

      <EditorialAgentRuleFromFindingDrawer review={review} />
    </>
  );
}
