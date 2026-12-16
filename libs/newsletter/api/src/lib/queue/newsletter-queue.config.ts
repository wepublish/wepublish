import { trackingKeysFromEnv } from '../tokens/newsletter-token';

/** What the SMTP channel needs from the environment (§7). */
export interface NewsletterQueueConfig {
  url: string;
  /** The medium's key prefix; its Redis user may touch nothing else (D12). */
  prefix: string;
  /** For the mail queue's limiter: the relay account's rate. */
  ratePerHour: number;
  /** The token keys by version. */
  keys: Map<number, Buffer>;
}

/** A new Brevo account's relay limit (O8). */
const DEFAULT_RATE_PER_HOUR = 100;

/**
 * `null` without a queue URL: the API boots, and the SMTP channel is not
 * available (D11). With one, anything missing or wrong stops the boot. An
 * unsubscribe link must never be minted without a key, and a rate of 0 would
 * hold every mail forever.
 */
export function readNewsletterQueueConfig(
  env: Record<string, string | undefined> = process.env
): NewsletterQueueConfig | null {
  const url = env['NEWSLETTER_QUEUE_REDIS_URL'];

  if (!url) {
    return null;
  }

  const prefix = env['NEWSLETTER_QUEUE_PREFIX'];

  if (!prefix) {
    throw new Error(
      'NEWSLETTER_QUEUE_PREFIX is required with NEWSLETTER_QUEUE_REDIS_URL'
    );
  }

  if (!env['NEWSLETTER_TRACKING_SECRET']) {
    throw new Error(
      'NEWSLETTER_TRACKING_SECRET is required with NEWSLETTER_QUEUE_REDIS_URL'
    );
  }

  const keys = trackingKeysFromEnv(env);
  const rate = env['NEWSLETTER_SEND_RATE_PER_HOUR'];

  if (rate !== undefined && !/^[1-9]\d*$/.test(rate)) {
    throw new Error(
      `NEWSLETTER_SEND_RATE_PER_HOUR must be a positive integer, not "${rate}"`
    );
  }

  return {
    url,
    prefix,
    ratePerHour: rate === undefined ? DEFAULT_RATE_PER_HOUR : Number(rate),
    keys,
  };
}
