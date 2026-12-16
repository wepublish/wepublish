import { InjectQueue } from '@nestjs/bullmq';
import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { JobState, Queue } from 'bullmq';
import {
  evidenceJobId,
  NEWSLETTER_EVIDENCE_QUEUE,
  NEWSLETTER_JOB_OPTIONS,
  NEWSLETTER_MAIL_QUEUE,
  NEWSLETTER_PREPARE_QUEUE,
  prepareJobId,
} from './newsletter-queue.constants';

export type NewsletterJobState = JobState | 'unknown' | 'missing';
export type NewsletterQueueStatus =
  'reachable' | 'not-configured' | 'unreachable';

export interface PrepareJobData {
  campaignId: string;
  generation: number;
}

export interface MailJobData {
  deliveryId: string;
}

export interface EvidenceJobData {
  deliveryId: string;
}

/** Past the honeypot window (§6.7), so a reclassified click never counts. */
export const EVIDENCE_DELAY_MS = 2 * 60_000;

const CHUNK = 1000;
const PING_TIMEOUT_MS = 3000;

/**
 * The send's access to its queues, and nothing else: payloads carry ids only
 * (about 1 KB a queued mail, §6.3). Without `NEWSLETTER_QUEUE_REDIS_URL` the
 * queues are not registered and every write refuses.
 *
 * It never calls `Queue.getWorkers()`: that runs `CLIENT LIST`, which the
 * medium's Redis user may not (§8).
 */
@Injectable()
export class NewsletterQueues {
  constructor(
    @Optional()
    @InjectQueue(NEWSLETTER_PREPARE_QUEUE)
    private prepare?: Queue<PrepareJobData>,
    @Optional()
    @InjectQueue(NEWSLETTER_MAIL_QUEUE)
    private mail?: Queue<MailJobData>,
    @Optional()
    @InjectQueue(NEWSLETTER_EVIDENCE_QUEUE)
    private evidence?: Queue<EvidenceJobData>
  ) {}

  get available() {
    return !!this.prepare && !!this.mail;
  }

  private queues() {
    if (!this.prepare || !this.mail) {
      throw new ServiceUnavailableException(
        'Die Versandwarteschlange ist nicht eingerichtet'
      );
    }

    return { prepare: this.prepare, mail: this.mail };
  }

  async addPrepare(campaignId: string, generation: number, delay: number) {
    await this.queues().prepare.add(
      'prepare',
      { campaignId, generation },
      {
        ...NEWSLETTER_JOB_OPTIONS,
        jobId: prepareJobId(campaignId, generation),
        delay: Math.max(0, delay),
      }
    );
  }

  /** A job that still exists keeps its id and is not doubled. */
  async addMails(deliveryIds: string[]) {
    const { mail } = this.queues();

    for (let i = 0; i < deliveryIds.length; i += CHUNK) {
      await mail.addBulk(
        deliveryIds.slice(i, i + CHUNK).map(deliveryId => ({
          name: 'mail',
          data: { deliveryId },
          opts: { ...NEWSLETTER_JOB_OPTIONS, jobId: deliveryId },
        }))
      );
    }
  }

  /**
   * The `clicked` evidence of a human click. While a job waits, its id keeps
   * it to one per delivery; the recorder's `providerEventId` covers later
   * clicks. Without the queue there is nothing to send either: dropped.
   */
  async addEvidence(deliveryId: string) {
    await this.evidence?.add(
      'evidence',
      { deliveryId },
      {
        ...NEWSLETTER_JOB_OPTIONS,
        jobId: evidenceJobId(deliveryId),
        delay: EVIDENCE_DELAY_MS,
      }
    );
  }

  private async stateOf(queue: Queue | undefined, jobId: string) {
    const job = await queue?.getJob(jobId);

    return job ? ((await job.getState()) as NewsletterJobState) : 'missing';
  }

  prepareJobState(campaignId: string, generation: number) {
    return this.stateOf(this.prepare, prepareJobId(campaignId, generation));
  }

  mailJobState(deliveryId: string) {
    return this.stateOf(this.mail, deliveryId);
  }

  /**
   * Removes a prepare job that has not started, for a cancel; or a failed
   * one, so a resume can add it again. An active job is left alone: the
   * campaign's status tells it to stop.
   */
  async removePrepare(
    campaignId: string,
    generation: number,
    states: NewsletterJobState[] = ['waiting', 'delayed', 'prioritized']
  ) {
    const job = await this.prepare?.getJob(
      prepareJobId(campaignId, generation)
    );

    if (
      !job ||
      !states.includes((await job.getState()) as NewsletterJobState)
    ) {
      return false;
    }

    await job.remove();

    return true;
  }

  /** For `/health`: whether the queue Redis answers. */
  async status(): Promise<NewsletterQueueStatus> {
    if (!this.prepare) {
      return 'not-configured';
    }

    try {
      const client = await this.prepare.getBackend().client;
      await Promise.race([
        client.runCommand('ping', []),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error('timeout')),
            PING_TIMEOUT_MS
          ).unref()
        ),
      ]);

      return 'reachable';
    } catch {
      return 'unreachable';
    }
  }
}
