import { randomBytes } from 'crypto';
import { Webhook } from 'standardwebhooks';

export type WebhookSignatureHeaders = {
  'webhook-id': string;
  'webhook-timestamp': string;
  'webhook-signature': string;
};

/** A new signing secret: 32 random bytes in the `whsec_` format. */
export const generateWebhookSecret = () =>
  `whsec_${randomBytes(32).toString('base64')}`;

/**
 * The id receivers de-duplicate by. It only depends on the event, so every
 * retry and every redelivery of a message carries the same one.
 */
export const webhookMessageId = (eventId: string) => `msg_${eventId}`;

/**
 * The three Standard Webhooks headers for one request. During a rotation the
 * old secret is passed too, and the signatures go out space-separated: a
 * receiver that still holds the old secret keeps verifying.
 */
export const signWebhook = ({
  id,
  timestamp,
  body,
  secrets,
}: {
  id: string;
  timestamp: Date;
  body: string;
  secrets: string[];
}): WebhookSignatureHeaders => ({
  'webhook-id': id,
  'webhook-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
  'webhook-signature': secrets
    .map(secret => new Webhook(secret).sign(id, timestamp, body))
    .join(' '),
});
