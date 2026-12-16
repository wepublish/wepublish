import { timingSafeEqual } from 'node:crypto';
import { EmailQualityEventType, NewsletterEventType } from '@prisma/client';

/** One relay event, as the webhook handler applies it (§6.8). */
export interface RelayEvent {
  /** From `X-Mailin-custom`. */
  deliveryId: string | null;
  /** The relay's message id, without angle brackets: the fallback correlation. */
  messageId: string | null;
  type: NewsletterEventType;
  /** What it says about the address, if anything. */
  evidence: EmailQualityEventType | null;
  detail: string | null;
  occurredAt: Date;
  /** Brevo's `id` names the webhook, not the event: message, event and time do. */
  providerEventId: string;
}

/**
 * Brevo's event names (shared with `brevo-mail-provider.ts`). Their meaning
 * differs from transactional mail: in a newsletter-only account an
 * unsubscribe or a block concerns this newsletter's consent, not the inbox.
 * Opens and clicks are not subscribed: we track them ourselves.
 */
const EVENTS: Record<
  string,
  { type: NewsletterEventType; evidence: EmailQualityEventType | null }
> = {
  delivered: { type: NewsletterEventType.delivered, evidence: null },
  soft_bounce: { type: NewsletterEventType.softBounce, evidence: null },
  hard_bounce: {
    type: NewsletterEventType.hardBounce,
    evidence: EmailQualityEventType.hardBounce,
  },
  invalid_email: {
    type: NewsletterEventType.hardBounce,
    evidence: EmailQualityEventType.invalid,
  },
  blocked: { type: NewsletterEventType.blocked, evidence: null },
  spam: {
    type: NewsletterEventType.complaint,
    evidence: EmailQualityEventType.spamComplaint,
  },
  unsubscribed: {
    type: NewsletterEventType.unsubscribe,
    evidence: EmailQualityEventType.optedOut,
  },
};

type BrevoEvent = {
  event?: string;
  'message-id'?: string;
  ts_event?: number;
  ts?: number;
  date?: string;
  reason?: string;
  'X-Mailin-custom'?: string;
};

const dateOf = (event: BrevoEvent) => {
  const seconds = event.ts_event ?? event.ts;

  if (typeof seconds === 'number') {
    return new Date(seconds * 1000);
  }

  const date = event.date ? new Date(event.date) : null;

  return date && !Number.isNaN(date.getTime()) ? date : new Date();
};

export function parseBrevoEvents(body: unknown): RelayEvent[] {
  const events = Array.isArray(body) ? body : [body];

  return events.flatMap((raw): RelayEvent[] => {
    if (!raw || typeof raw !== 'object') {
      return [];
    }

    const event = raw as BrevoEvent;
    const mapped = EVENTS[event.event ?? ''];
    const deliveryId = event['X-Mailin-custom']?.trim() || null;
    const rawMessageId = event['message-id']?.trim() || null;

    if (!mapped || (!deliveryId && !rawMessageId)) {
      return [];
    }

    return [
      {
        deliveryId,
        messageId: rawMessageId?.replace(/^<|>$/g, '') ?? null,
        ...mapped,
        detail: event.reason?.trim() || null,
        occurredAt: dateOf(event),
        providerEventId: `brevo:${rawMessageId ?? deliveryId}:${event.event}:${
          event.ts_event ?? event.ts ?? event.date ?? ''
        }`,
      },
    ];
  });
}

/** Brevo signs nothing: the URL carries a key, compared in constant time. */
export function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}
