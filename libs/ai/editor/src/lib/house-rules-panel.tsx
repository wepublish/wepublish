import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Alert, Button, LinearProgress, Typography } from '@mui/material';
import {
  type EditorialAgentProviderFragment,
  type EditorialHouseRuleRunFragment,
  EditorialAgentDocument,
  EditorialHouseRuleRunStatus,
  EditorialHouseRulesDocument,
  ResumeEditorialHouseRuleRunDocument,
  StopEditorialHouseRuleRunDocument,
} from '@wepublish/editor/api';
import { enqueueSnackbar, humanizeError } from '@wepublish/ui/editor';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MdAutoStories, MdSettings } from 'react-icons/md';
import { Link as RouterLink } from 'react-router-dom';

import { editorialAgentRuleRoutes } from './editorial-agent.view';
import { HouseRulesStartDialog } from './house-rules-start-dialog';
import { answeringProvider } from './provider';

const DEFAULT_POLL_INTERVAL_MS = 2500;
const INTERRUPTED = /^Reading was interrupted/;

export const HouseRulesPanelWrapper = styled.section`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.5)};
  max-width: 110ch;
  margin-bottom: ${({ theme }) => theme.spacing(4)};
  padding: ${({ theme }) => theme.spacing(2)};
  border: 1px solid ${({ theme }) => theme.vars.palette.divider};
  border-radius: ${({ theme }) => theme.shape.borderRadius}px;
  background-color: ${({ theme }) => theme.vars.palette.background.paper};
`;

export const HouseRulesPanelActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing(1)};
`;

const onErrorToast = (error: Error) => {
  enqueueSnackbar(humanizeError(error), {
    variant: 'error',
    autoHideDuration: 8000,
  });
};

export type HouseRulesPanelProps = {
  canUpdate: boolean;
  providers: readonly EditorialAgentProviderFragment[];
  pollInterval?: number;
};

/** Finds the rules a medium follows; every pass is started by a person. */
export function HouseRulesPanel({
  canUpdate,
  providers,
  pollInterval = DEFAULT_POLL_INTERVAL_MS,
}: HouseRulesPanelProps) {
  const { t } = useTranslation();
  const client = useApolloClient();
  const [isStartOpen, setStartOpen] = useState(false);
  const { data, startPolling, stopPolling } = useQuery(
    EditorialHouseRulesDocument
  );
  const run = data?.editorialHouseRules.latestRun;
  const running = run?.status === EditorialHouseRuleRunStatus.Running;
  const provider = answeringProvider(
    providers,
    data?.editorialHouseRules.providerId
  );
  const wasRunning = useRef(false);

  useEffect(() => {
    if (running) {
      startPolling(pollInterval);
    }

    return stopPolling;
  }, [running, pollInterval, startPolling, stopPolling]);

  useEffect(() => {
    if (wasRunning.current && !running) {
      void client.refetchQueries({ include: [EditorialAgentDocument] });
    }

    wasRunning.current = running;
  }, [client, running]);

  const [stop, { loading: isStopping }] = useMutation(
    StopEditorialHouseRuleRunDocument,
    { onError: onErrorToast }
  );
  const [resume, { loading: isResuming }] = useMutation(
    ResumeEditorialHouseRuleRunDocument,
    { onError: onErrorToast }
  );

  const canResume =
    run?.status === EditorialHouseRuleRunStatus.Failed ||
    run?.status === EditorialHouseRuleRunStatus.Stopped;

  return (
    <HouseRulesPanelWrapper aria-label={t('editorialAgent.houseRules.title')}>
      <Typography
        variant="h6"
        component="h2"
      >
        {t('editorialAgent.houseRules.title')}
      </Typography>

      <Typography
        variant="body2"
        sx={{ color: 'text.secondary', maxWidth: '80ch' }}
      >
        {t('editorialAgent.houseRules.intro')}
      </Typography>

      {run && <HouseRuleRunState run={run} />}

      {canUpdate && data && (
        <HouseRulesPanelActions>
          {running ?
            <Button
              variant="outlined"
              disabled={isStopping}
              onClick={() => stop({ variables: { id: run.id } })}
            >
              {t('editorialAgent.houseRules.stop')}
            </Button>
          : <>
              {canResume && (
                <Button
                  variant="contained"
                  disabled={isResuming || !provider}
                  onClick={() => resume({ variables: { id: run.id } })}
                >
                  {t('editorialAgent.houseRules.resume')}
                </Button>
              )}

              <Button
                variant={run ? 'outlined' : 'contained'}
                startIcon={<MdAutoStories />}
                disabled={!provider}
                onClick={() => setStartOpen(true)}
              >
                {run ?
                  t('editorialAgent.houseRules.findAgain')
                : t('editorialAgent.houseRules.find')}
              </Button>
            </>
          }

          <Button
            component={RouterLink}
            to={editorialAgentRuleRoutes.settings}
            variant="text"
            startIcon={<MdSettings />}
          >
            {t('editorialAgent.houseRules.settings')}
          </Button>
        </HouseRulesPanelActions>
      )}

      <HouseRulesStartDialog
        open={isStartOpen}
        onClose={() => setStartOpen(false)}
        providerName={provider?.name ?? ''}
      />
    </HouseRulesPanelWrapper>
  );
}

type HouseRuleRunStateProps = {
  run: EditorialHouseRuleRunFragment;
};

export function HouseRuleRunState({ run }: HouseRuleRunStateProps) {
  const { t, i18n } = useTranslation();
  const language = i18n.language || undefined;
  const count = (value: number) =>
    new Intl.NumberFormat(language).format(value);
  const progress = {
    done: count(run.processedArticles),
    total: count(run.articleCount),
  };
  const skipped = run.skippedArticles > 0 && (
    <Typography
      variant="body2"
      sx={{ color: 'text.secondary' }}
    >
      {t('editorialAgent.houseRules.skipped', {
        articles: count(run.skippedArticles),
      })}
    </Typography>
  );

  switch (run.status) {
    case EditorialHouseRuleRunStatus.Running: {
      const allRead = run.processedArticles >= run.articleCount;
      const label =
        allRead ?
          t('editorialAgent.houseRules.merging')
        : t('editorialAgent.houseRules.progress', progress);

      return (
        <div>
          <Typography
            variant="body2"
            sx={{ marginBottom: 1 }}
          >
            {label}
          </Typography>

          <LinearProgress
            aria-label={label}
            {...(allRead ?
              {}
            : {
                variant: 'determinate' as const,
                value: Math.round(
                  (run.processedArticles / run.articleCount) * 100
                ),
              })}
          />

          <Typography
            variant="caption"
            sx={{ display: 'block', color: 'text.secondary', marginTop: 1 }}
          >
            {t('editorialAgent.houseRules.background')}
          </Typography>
        </div>
      );
    }

    case EditorialHouseRuleRunStatus.Failed:
      return (
        <Alert severity="warning">
          {t('editorialAgent.houseRules.failed', progress)}{' '}
          {INTERRUPTED.test(run.error ?? '') ?
            t('editorialAgent.houseRules.interrupted')
          : run.error}{' '}
          {t('editorialAgent.houseRules.resumeInfo')}
        </Alert>
      );

    case EditorialHouseRuleRunStatus.Stopped:
      return (
        <Alert severity="info">
          <span>{t('editorialAgent.houseRules.stopped', progress)}</span>{' '}
          <span>{t('editorialAgent.houseRules.resumeInfo')}</span>
        </Alert>
      );

    default:
      return (
        <div>
          <Typography variant="body2">
            {t('editorialAgent.houseRules.last', {
              date: new Intl.DateTimeFormat(language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }).format(new Date(run.finishedAt ?? run.createdAt)),
              articles: count(run.processedArticles - run.skippedArticles),
            })}
          </Typography>

          {skipped}
        </div>
      );
  }
}
