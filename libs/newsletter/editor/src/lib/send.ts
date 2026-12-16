import {
  NewsletterSendAlert,
  NewsletterSendStatus,
} from '@wepublish/editor/api';
import { slugify } from '@wepublish/utils';

export type SendRate = {
  recipients: number;
  queuedAhead: number;
  ratePerHour: number;
};

const HOUR = 60 * 60 * 1000;

export function expectedEnd(
  start: Date,
  { recipients, queuedAhead, ratePerHour }: SendRate
): { end: Date; hours: number } | null {
  if (!(ratePerHour > 0)) {
    return null;
  }

  const mails = queuedAhead + recipients;

  return {
    end: new Date(start.getTime() + Math.round((mails * HOUR) / ratePerHour)),
    hours: mails / ratePerHour,
  };
}

export function durationOf(hours: number) {
  const minutes = Math.max(1, Math.round(hours * 60));

  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

type SendStatusOf = {
  sendStatus?: NewsletterSendStatus | null;
};

export function canSchedule({
  sendStatus,
  startedAt,
}: SendStatusOf & { startedAt?: string | null }) {
  if (startedAt) {
    return false;
  }

  return (
    !sendStatus ||
    sendStatus === NewsletterSendStatus.Failed ||
    sendStatus === NewsletterSendStatus.Canceled
  );
}

const RUNNING = new Set<NewsletterSendStatus>([
  NewsletterSendStatus.Scheduled,
  NewsletterSendStatus.Preparing,
  NewsletterSendStatus.Sending,
  NewsletterSendStatus.Paused,
]);

export function isRunning(sendStatus?: NewsletterSendStatus | null) {
  return !!sendStatus && RUNNING.has(sendStatus);
}

export function sendControls({
  sendStatus,
  sendAlert,
}: SendStatusOf & { sendAlert?: NewsletterSendAlert | null }) {
  const running = isRunning(sendStatus);

  return {
    pause: sendStatus === NewsletterSendStatus.Sending,
    resume:
      sendStatus === NewsletterSendStatus.Paused || (running && !!sendAlert),
    cancel: running,
  };
}

const DUE_WITHIN_MS = 60_000;

export function pollIntervalOf(
  sendStatus?: NewsletterSendStatus | null,
  scheduledAt?: string | Date | null,
  now = new Date()
) {
  switch (sendStatus) {
    case NewsletterSendStatus.Preparing:
    case NewsletterSendStatus.Sending:
      return 5000;
    case NewsletterSendStatus.Scheduled:
      return (
          scheduledAt &&
            new Date(scheduledAt).getTime() - now.getTime() <= DUE_WITHIN_MS
        ) ?
          5000
        : 30000;
    default:
      return 0;
  }
}

export const MAX_TEST_ADDRESSES = 10;

export function parseEmails(input: string) {
  const seen = new Set<string>();
  const emails: string[] = [];

  for (const email of input.split(/[\s,;]+/)) {
    const key = email.toLowerCase();

    if (email && !seen.has(key)) {
      seen.add(key);
      emails.push(email);
    }
  }

  return emails;
}

export function utmCampaignOf(title: string) {
  return slugify(title);
}

export function preheaderOf(document: unknown) {
  if (document && typeof document === 'object' && 'preheader' in document) {
    const { preheader } = document as { preheader?: unknown };

    return typeof preheader === 'string' ? preheader : '';
  }

  return '';
}
