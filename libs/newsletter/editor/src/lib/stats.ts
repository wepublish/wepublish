import type {
  NewsletterHourStats,
  NewsletterLinkStats,
  NewsletterSkipReason,
} from '@wepublish/editor/api';

export const reportPath = (id: string) => `/newsletter/report/${id}`;

/** The report's hourly chart covers the first three days of a send. */
export const CHART_HOURS = 72;

/** Above this share of the delivered mails, complaints are a warning (§6.9). */
export const COMPLAINT_WARN_RATE = 0.001;

/** How long the relay's delivery webhooks get before a gap counts. */
const RELAY_GRACE_MS = 60 * 60 * 1000;

type Hour = Pick<NewsletterHourStats, 'hour' | 'opens' | 'clicks'>;

/** Every hour of the chart; the API leaves out the hours without a hit. */
export function fillHours(hourly: Hour[]): Hour[] {
  const byHour = new Map(hourly.map(hour => [hour.hour, hour]));

  return Array.from({ length: CHART_HOURS }, (_, hour) => ({
    hour,
    opens: byHour.get(hour)?.opens ?? 0,
    clicks: byHour.get(hour)?.clicks ?? 0,
  }));
}

export const complaintWarning = (rate: number | null | undefined) =>
  !!rate && rate > COMPLAINT_WARN_RATE;

/**
 * The relay confirmed fewer than half of the delivered mails an hour after
 * the send ended: its delivery webhooks are most likely not arriving.
 */
export function relayGapWarning(
  {
    delivered,
    confirmedByRelay,
  }: { delivered: number; confirmedByRelay: number },
  finishedAt: string | null | undefined,
  now: Date
) {
  if (!finishedAt || !delivered) {
    return false;
  }

  if (now.getTime() - new Date(finishedAt).getTime() < RELAY_GRACE_MS) {
    return false;
  }

  return confirmedByRelay < delivered / 2;
}

export const skipReasonKey = (reason: NewsletterSkipReason) =>
  `newsletter.stats.skipReason.${reason}`;

// Link texts from the editor may carry zero-width characters around them.
const INVISIBLE =
  /^[\s\u200b-\u200d\u2060\ufeff]+|[\s\u200b-\u200d\u2060\ufeff]+$/g;

export const linkLabel = ({
  label,
  url,
}: Pick<NewsletterLinkStats, 'label' | 'url'>) =>
  label?.replace(INVISIBLE, '') || url;
