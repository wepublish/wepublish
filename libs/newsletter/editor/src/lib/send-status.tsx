import { Chip } from '@mui/material';
import type { ChipProps } from '@mui/material';
import {
  NewsletterSendAlert,
  NewsletterSendStatus,
} from '@wepublish/editor/api';
import { useTranslation } from 'react-i18next';

/** The i18n key of a send status. */
export const sendStatusKey = (status: NewsletterSendStatus) =>
  `newsletter.sendStatus.${status}`;

/** The i18n key of an alert, which outranks the status it is raised on. */
export const sendAlertKey = (alert: NewsletterSendAlert) =>
  `newsletter.sendAlert.${alert}`;

const COLOR: Record<NewsletterSendStatus, ChipProps['color']> = {
  [NewsletterSendStatus.Scheduled]: 'info',
  [NewsletterSendStatus.Preparing]: 'info',
  [NewsletterSendStatus.Sending]: 'primary',
  [NewsletterSendStatus.Paused]: 'warning',
  [NewsletterSendStatus.Sent]: 'success',
  [NewsletterSendStatus.Canceled]: 'default',
  [NewsletterSendStatus.Failed]: 'error',
};

/** The compact state of a send, for the campaign list. */
export function SendStatusChip({
  status,
  alert,
}: {
  status: NewsletterSendStatus;
  alert?: NewsletterSendAlert | null;
}) {
  const { t } = useTranslation();

  return (
    <Chip
      size="small"
      variant={alert ? 'filled' : 'outlined'}
      color={alert ? 'error' : COLOR[status]}
      label={alert ? t(sendAlertKey(alert)) : t(sendStatusKey(status))}
    />
  );
}
