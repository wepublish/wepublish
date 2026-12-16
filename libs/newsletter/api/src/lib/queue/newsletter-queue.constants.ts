import type { JobsOptions } from 'bullmq';

export const NEWSLETTER_PREPARE_QUEUE = 'newsletter-prepare';
/** Rate-limited to the relay account's rate (§6.3). */
export const NEWSLETTER_MAIL_QUEUE = 'newsletter-mail';
/** No limiter, so evidence never takes send capacity. */
export const NEWSLETTER_EVIDENCE_QUEUE = 'newsletter-evidence';
/** Concurrency 1, so a long import never holds a prepare job (§6.11). */
export const NEWSLETTER_IMPORT_QUEUE = 'newsletter-import';

export const NEWSLETTER_QUEUES = [
  NEWSLETTER_PREPARE_QUEUE,
  NEWSLETTER_MAIL_QUEUE,
  NEWSLETTER_EVIDENCE_QUEUE,
  NEWSLETTER_IMPORT_QUEUE,
] as const;

/** `NewsletterQueueConfig`, or null when the queue is not configured. */
export const NEWSLETTER_QUEUE_CONFIG = Symbol('NEWSLETTER_QUEUE_CONFIG');

/**
 * The mail, prepare and evidence jobs (§6.3). A mail job is retried only
 * when the relay certainly did not take the message (P11). A failed job is
 * kept a week for the alert and recovery to look at.
 */
export const NEWSLETTER_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 30_000 },
  removeOnComplete: true,
  removeOnFail: { age: 7 * 24 * 3600 },
};

export const MAIL_CONCURRENCY = 5;

/**
 * One mail every `3600 / rate` seconds: the hour's mails are spread evenly,
 * so they come out the same whether the relay counts by the clock hour or a
 * rolling window. The limiter lives in Redis, so it holds across replicas.
 */
export const mailWorkerOptions = (ratePerHour: number) => ({
  concurrency: MAIL_CONCURRENCY,
  limiter: { max: 1, duration: Math.ceil(3_600_000 / ratePerHour) },
});

/**
 * BullMQ refuses `:` in a custom job id (it separates its keys), so the ids
 * of §6.3 use `-`. With the generation in it, a failed prepare job, which is
 * kept for a week, never blocks the next schedule.
 */
export const prepareJobId = (campaignId: string, generation: number) =>
  `prepare-${campaignId}-${generation}`;

export const evidenceJobId = (deliveryId: string) => `evidence-${deliveryId}`;
