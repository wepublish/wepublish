import { Injectable, Logger, Type } from '@nestjs/common';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { NewsletterMailService } from '../send/newsletter-mail.service';
import {
  NewsletterPrepareService,
  PrepareStale,
} from '../send/newsletter-prepare.service';
import { SnapshotError } from '../send/newsletter-snapshot.service';
import { NewsletterTrackingService } from '../tracking/newsletter-tracking.service';
import { NewsletterQueueConfig } from './newsletter-queue.config';
import {
  EvidenceJobData,
  MailJobData,
  PrepareJobData,
} from './newsletter-queues';
import {
  mailWorkerOptions,
  NEWSLETTER_EVIDENCE_QUEUE,
  NEWSLETTER_MAIL_QUEUE,
  NEWSLETTER_PREPARE_QUEUE,
} from './newsletter-queue.constants';

/** How long the relay's throttling holds the whole mail queue (§6.4). */
const THROTTLE_PAUSE_MS = 60_000;

const isLastAttempt = (job: Job) =>
  job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * The prepare job (§6.4). A compile error cannot be fixed by a retry and
 * fails the campaign at once; anything else is retried, and the last
 * attempt fails the campaign. A stale job ends quietly.
 */
@Injectable()
export class NewsletterPrepareProcessor extends WorkerHost {
  private logger = new Logger('NewsletterPrepareProcessor');

  constructor(private prepare: NewsletterPrepareService) {
    super();
  }

  async process(job: Job<PrepareJobData>): Promise<void> {
    const { campaignId, generation } = job.data;

    try {
      await this.prepare.prepare(campaignId, generation);
    } catch (error) {
      if (error instanceof PrepareStale) {
        return;
      }

      if (error instanceof SnapshotError) {
        await this.prepare.fail(campaignId, generation, error.message);
        throw new UnrecoverableError(error.message);
      }

      if (isLastAttempt(job)) {
        await this.prepare.fail(campaignId, generation, messageOf(error));
      }

      throw error;
    }
  }

  /**
   * The backstop for a job that fails for good without the processor
   * running, e.g. one that stalled more often than allowed. `fail` changes
   * only a `preparing` campaign of the job's generation.
   */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<PrepareJobData> | undefined, error: Error) {
    if (!job || job.attemptsMade < (job.opts.attempts ?? 1)) {
      return;
    }

    try {
      await this.prepare.fail(
        job.data.campaignId,
        job.data.generation,
        error.message
      );
    } catch (failError) {
      this.logger.error(failError);
    }
  }
}

/** The mail job (§6.4): one delivery row per job. */
@Injectable()
export class NewsletterMailProcessor extends WorkerHost {
  constructor(private mails: NewsletterMailService) {
    super();
  }

  async process(job: Job<MailJobData>): Promise<void> {
    const outcome = await this.mails.deliver(job.data.deliveryId, {
      lastAttempt: isLastAttempt(job),
    });

    if (outcome === 'throttled') {
      // Holds the whole queue and does not use up an attempt.
      await this.worker.rateLimit(THROTTLE_PAUSE_MS);
      throw Worker.RateLimitError();
    }
  }
}

/**
 * The delayed `clicked` evidence (§6.7): recorded only if the click is still
 * human two minutes later. A failed record is retried.
 */
@Injectable()
export class NewsletterEvidenceProcessor extends WorkerHost {
  constructor(private tracking: NewsletterTrackingService) {
    super();
  }

  async process(job: Job<EvidenceJobData>): Promise<void> {
    await this.tracking.recordClickEvidence(job.data.deliveryId);
  }
}

/**
 * The processors, bound to their queues. Built per registration, because the
 * mail worker's limiter comes from the environment and `@nestjs/bullmq` reads
 * the worker options from the class's decorator.
 */
export function newsletterProcessors(
  config: Pick<NewsletterQueueConfig, 'ratePerHour'>
): Type[] {
  @Processor(NEWSLETTER_PREPARE_QUEUE)
  class PrepareWorker extends NewsletterPrepareProcessor {}

  @Processor(NEWSLETTER_MAIL_QUEUE, mailWorkerOptions(config.ratePerHour))
  class MailWorker extends NewsletterMailProcessor {}

  @Processor(NEWSLETTER_EVIDENCE_QUEUE)
  class EvidenceWorker extends NewsletterEvidenceProcessor {}

  return [PrepareWorker, MailWorker, EvidenceWorker];
}
