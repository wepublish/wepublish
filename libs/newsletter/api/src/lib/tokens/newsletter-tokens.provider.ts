import { Provider } from '@nestjs/common';
import { NewsletterTokens, trackingKeysFromEnv } from './newsletter-token';

/**
 * The token signer of every public newsletter link, or null without
 * `NEWSLETTER_TRACKING_SECRET`. The queue module refuses to boot without the
 * key (§6.3), so a send always has one; without a queue the public endpoints
 * answer as for a broken link.
 */
export const NEWSLETTER_TOKENS = Symbol('NEWSLETTER_TOKENS');

/** `HOST_URL`: the default origin of the tracking and unsubscribe endpoints (§6.6). */
export const NEWSLETTER_HOST_URL = Symbol('NEWSLETTER_HOST_URL');

/**
 * The medium in `Feedback-ID` (§6.4): the queue prefix, which is one per
 * medium on the shared queue Redis.
 */
export const NEWSLETTER_MEDIUM = Symbol('NEWSLETTER_MEDIUM');

export const newsletterTokenProviders: Provider[] = [
  {
    provide: NEWSLETTER_TOKENS,
    useFactory: () => {
      const keys = trackingKeysFromEnv(process.env);

      return keys.size ? new NewsletterTokens(keys) : null;
    },
  },
  {
    provide: NEWSLETTER_HOST_URL,
    useFactory: () =>
      (process.env['HOST_URL'] || 'http://localhost:4000').replace(/\/+$/, ''),
  },
  {
    provide: NEWSLETTER_MEDIUM,
    useFactory: () => process.env['NEWSLETTER_QUEUE_PREFIX'] || 'wepublish',
  },
];
