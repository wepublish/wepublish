/**
 * The «Versand» plugin in the left sidebar: where an SMTP send stands, what
 * went wrong with it, and the buttons that act on it.
 *
 * The editor page polls the send state (see `pollIntervalOf`) and hands it in
 * through `SendContext`; the mutations here answer with the same fragment, so
 * Apollo's cache updates the page's query and the panel with it.
 *
 * Plain HTML in the light-only Puck page, like the other plugins; only the
 * cancel confirmation is a MUI dialog, as the send dialogs are.
 */
import { useMutation, useQuery } from '@apollo/client/react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import type { NewsletterCampaignSendStateFragment } from '@wepublish/editor/api';
import {
  CancelNewsletterCampaignDocument,
  NewsletterSendAlert,
  NewsletterSendEstimateDocument,
  NewsletterSendStatus,
  PauseNewsletterCampaignDocument,
  ResumeNewsletterCampaignDocument,
} from '@wepublish/editor/api';
import { humanizeError, useHasPermission } from '@wepublish/ui/editor';
import { createContext, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { durationText, formatCount, formatDateTime } from './format';
import { expectedEnd, sendControls } from './send';
import { sendStatusKey } from './send-status';
import { reportPath } from './stats';

const CAN_SEND = ['CAN_SEND_NEWSLETTER_CAMPAIGN'];

export const SENDER_INTEGRATION_PATH = '/integrations/newsletter-sender';

export interface SendContextState {
  campaignId: string;
  listName: string | null;
  /** Null until the first answer, and for an issue that never went out. */
  state: NewsletterCampaignSendStateFragment | null;
}

/** How the editor page hands the polled state to the plugin. */
export const SendContext = createContext<SendContextState>({
  campaignId: '',
  listName: null,
  state: null,
});

export function SendSection() {
  const { campaignId, listName, state } = useContext(SendContext);

  return (
    <SendProgress
      campaignId={campaignId}
      listName={listName}
      state={state}
    />
  );
}

export function SendProgress({
  campaignId,
  listName,
  state,
}: SendContextState) {
  const { t, i18n } = useTranslation();
  const canSend = useHasPermission(CAN_SEND);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState('');

  const status = state?.sendStatus ?? null;
  const running =
    status === NewsletterSendStatus.Sending ||
    status === NewsletterSendStatus.Preparing ||
    status === NewsletterSendStatus.Scheduled;

  // Only for the relay's rate: the estimate walks the whole list, so it is
  // asked for once per page, while a send is under way.
  const estimate = useQuery(NewsletterSendEstimateDocument, {
    variables: { id: campaignId },
    skip: !running,
  });

  const [pause, pausing] = useMutation(PauseNewsletterCampaignDocument);
  const [resume, resuming] = useMutation(ResumeNewsletterCampaignDocument);
  const [cancel, canceling] = useMutation(CancelNewsletterCampaignDocument);
  const busy = pausing.loading || resuming.loading || canceling.loading;

  const run = async (action: typeof pause | typeof resume | typeof cancel) => {
    setError('');

    try {
      await action({ variables: { id: campaignId } });
    } catch (cause) {
      setError(humanizeError(cause));
    }
  };

  if (!state || !status) {
    return (
      <div className="send-panel">
        <div className="report-heading">
          <h2>{t('newsletter.progress.heading')}</h2>
        </div>
        <p className="send-note">{t('newsletter.progress.notSent')}</p>
      </div>
    );
  }

  const counts = state.deliveryCounts;
  const waiting = counts.pending + counts.sending;
  const recipients = counts.total - counts.skipped;
  const done = counts.sent + counts.failed + counts.unknown;
  const percent = recipients ? Math.floor((done / recipients) * 100) : 0;
  const controls = sendControls(state);
  const rate = estimate.data?.newsletterSendEstimate;
  const language = i18n.language;

  const end =
    !rate ? null
    : status === NewsletterSendStatus.Scheduled && state.scheduledAt ?
      expectedEnd(new Date(state.scheduledAt), rate)
    : status === NewsletterSendStatus.Sending ?
      expectedEnd(new Date(), {
        recipients: waiting,
        queuedAhead: 0,
        ratePerHour: rate.ratePerHour,
      })
    : null;

  const tiles = [
    { key: 'pending', count: waiting },
    { key: 'sent', count: counts.sent },
    { key: 'failed', count: counts.failed },
    { key: 'unknown', count: counts.unknown },
    { key: 'skipped', count: counts.skipped },
  ];

  return (
    <div className="send-panel">
      <div className="report-heading">
        <h2>{t('newsletter.progress.heading')}</h2>
        <span
          className="send-status"
          data-kind={state.sendAlert ? 'error' : status}
        >
          {t(sendStatusKey(status))}
        </span>
      </div>

      {state.sendAlert === NewsletterSendAlert.Stalled && (
        <div
          className="send-alert"
          role="alert"
        >
          <strong>{t('newsletter.progress.stalledTitle')}</strong>
          <p>{t('newsletter.progress.stalledText')}</p>
        </div>
      )}
      {state.sendAlert === NewsletterSendAlert.Overdue && (
        <div
          className="send-alert"
          role="alert"
        >
          <strong>{t('newsletter.progress.overdueTitle')}</strong>
          <p>
            {t('newsletter.progress.overdueText', {
              time:
                state.scheduledAt ?
                  formatDateTime(state.scheduledAt, language)
                : '–',
            })}
          </p>
        </div>
      )}
      {state.sendError && (
        <div
          className="send-alert"
          role="alert"
        >
          <strong>
            {status === NewsletterSendStatus.Paused ?
              t('newsletter.progress.pausedByError')
            : t('newsletter.progress.failedWithError')}
          </strong>
          <p>
            <code className="send-error-text">{state.sendError}</code>
          </p>
          <p>{t('newsletter.progress.errorHint')}</p>
          <Link
            className="editor-link"
            to={SENDER_INTEGRATION_PATH}
          >
            {t('newsletter.progress.toIntegration')}
          </Link>
        </div>
      )}

      <dl className="send-facts">
        {listName && (
          <>
            <dt>{t('newsletter.progress.list')}</dt>
            <dd>{listName}</dd>
          </>
        )}
        {state.scheduledAt && (
          <>
            <dt>{t('newsletter.progress.scheduledAt')}</dt>
            <dd>{formatDateTime(state.scheduledAt, language)}</dd>
          </>
        )}
        {state.startedAt && (
          <>
            <dt>{t('newsletter.progress.startedAt')}</dt>
            <dd>{formatDateTime(state.startedAt, language)}</dd>
          </>
        )}
        {state.finishedAt && (
          <>
            <dt>{t('newsletter.progress.finishedAt')}</dt>
            <dd>{formatDateTime(state.finishedAt, language)}</dd>
          </>
        )}
      </dl>

      {recipients > 0 && (
        <>
          <p className="send-processed">
            <strong>{`${formatCount(done, language)} / ${formatCount(recipients, language)}`}</strong>{' '}
            {t('newsletter.progress.processed', { percent })}
          </p>
          <span
            className="report-meter"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-label={t('newsletter.progress.processedLabel')}
          >
            <span
              className="report-meter-fill"
              style={{ width: `${percent}%` }}
            />
          </span>
        </>
      )}

      {end && (
        <p className="send-note">
          <strong>{t('newsletter.progress.expectedEnd')}</strong>{' '}
          {t('newsletter.progress.expectedEndValue', {
            end: formatDateTime(end.end, language),
            duration: durationText(t, end.hours),
            rate: formatCount(rate?.ratePerHour ?? 0, language),
          })}
        </p>
      )}

      <ul className="send-tiles">
        {tiles.map(({ key, count }) => (
          <li
            key={key}
            className="send-tile"
            data-kind={key}
          >
            <strong>{formatCount(count, language)}</strong>
            <span>{t(`newsletter.progress.${key}`)}</span>
          </li>
        ))}
      </ul>

      {counts.unknown > 0 && (
        <p className="send-note">{t('newsletter.progress.unknownHint')}</p>
      )}

      {state.startedAt && (
        <p className="send-note send-report">
          <Link
            className="editor-link"
            to={reportPath(campaignId)}
          >
            {t('newsletter.stats.open')}
          </Link>
        </p>
      )}

      {canSend && (controls.pause || controls.resume || controls.cancel) && (
        <div className="send-actions">
          {controls.resume && (
            <button
              type="button"
              className="editor-save"
              disabled={busy}
              onClick={() => run(resume)}
            >
              {t('newsletter.progress.resume')}
            </button>
          )}
          {controls.pause && (
            <button
              type="button"
              className="editor-secondary"
              disabled={busy}
              onClick={() => run(pause)}
            >
              {t('newsletter.progress.pause')}
            </button>
          )}
          {controls.cancel && (
            <button
              type="button"
              className="editor-secondary"
              data-kind="danger"
              disabled={busy}
              onClick={() => setConfirmCancel(true)}
            >
              {t('newsletter.progress.cancel')}
            </button>
          )}
        </div>
      )}
      {error && (
        <p
          className="send-note"
          data-kind="error"
          role="alert"
        >
          {error}
        </p>
      )}

      <dl className="send-facts">
        <dt>{t('newsletter.send.subject')}</dt>
        <dd>{state.subject || '–'}</dd>
        <dt>{t('newsletter.send.tracking')}</dt>
        <dd>
          {state.trackOpens && state.trackClicks ?
            t('newsletter.send.trackingBoth')
          : state.trackOpens ?
            t('newsletter.send.trackingOpens')
          : state.trackClicks ?
            t('newsletter.send.trackingClicks')
          : t('newsletter.send.trackingNone')}
        </dd>
        <dt>{t('newsletter.send.utmShort')}</dt>
        <dd>{state.utmCampaign || '–'}</dd>
      </dl>

      <Dialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
      >
        <DialogTitle>{t('newsletter.progress.cancelTitle')}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {state.startedAt ?
              t('newsletter.progress.cancelStarted', {
                waiting: formatCount(waiting, language),
                sent: formatCount(counts.sent, language),
              })
            : t('newsletter.progress.cancelScheduled')}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            variant="text"
            onClick={() => setConfirmCancel(false)}
          >
            {state.startedAt ?
              t('newsletter.progress.keepSending')
            : t('newsletter.progress.keepScheduled')}
          </Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => {
              setConfirmCancel(false);
              void run(cancel);
            }}
          >
            {t('newsletter.progress.confirmCancel')}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}
