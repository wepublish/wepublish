const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/**
 * The wait after the first, second, … failed attempt, as the Standard
 * Webhooks spec recommends. The first attempt goes out at once, so ten
 * attempts spread over a little more than three days.
 */
const RETRY_DELAYS_MS = [
  5 * SECOND,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  5 * HOUR,
  10 * HOUR,
  14 * HOUR,
  20 * HOUR,
  24 * HOUR,
];

export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

const JITTER = 0.2;
const MAX_RETRY_AFTER_MS = 24 * HOUR;

/**
 * How long to wait after `attemptCount` failed attempts, or null when the
 * delivery has used them all. A receiver's `Retry-After` can lengthen the
 * wait up to a day; it can never shorten it.
 */
export const nextAttemptDelayMs = (
  attemptCount: number,
  {
    retryAfterMs,
    random = Math.random,
  }: { retryAfterMs?: number; random?: () => number } = {}
): number | null => {
  const scheduled = RETRY_DELAYS_MS[attemptCount - 1];

  if (scheduled === undefined) {
    return null;
  }

  return Math.max(
    Math.round(scheduled * (1 + JITTER * random())),
    Math.min(retryAfterMs ?? 0, MAX_RETRY_AFTER_MS)
  );
};

/** `Retry-After` as milliseconds from `now`: seconds or an HTTP date. */
export const parseRetryAfter = (
  value: string | null | undefined,
  now = new Date()
): number | undefined => {
  if (!value) {
    return undefined;
  }

  if (/^\d+$/.test(value.trim())) {
    return Number(value) * SECOND;
  }

  const date = Date.parse(value);
  const wait = date - now.getTime();

  return Number.isFinite(date) && wait > 0 ? wait : undefined;
};
