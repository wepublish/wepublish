import { Job, UnrecoverableError, Worker } from 'bullmq';
import { NewsletterMailService } from '../send/newsletter-mail.service';
import {
  NewsletterPrepareService,
  PrepareStale,
} from '../send/newsletter-prepare.service';
import { SnapshotError } from '../send/newsletter-snapshot.service';
import { NewsletterTrackingService } from '../tracking/newsletter-tracking.service';
import {
  NEWSLETTER_EVIDENCE_QUEUE,
  NEWSLETTER_MAIL_QUEUE,
  NEWSLETTER_PREPARE_QUEUE,
} from './newsletter-queue.constants';
import { EvidenceJobData } from './newsletter-queues';
import {
  NewsletterEvidenceProcessor,
  NewsletterMailProcessor,
  NewsletterPrepareProcessor,
  newsletterProcessors,
} from './newsletter-processors';

const jobOf = <T>(data: T, attemptsMade = 0, attempts = 5) =>
  ({ data, attemptsMade, opts: { attempts } }) as unknown as Job<T>;

describe('NewsletterPrepareProcessor', () => {
  let prepare: {
    prepare: ReturnType<typeof vi.fn>;
    fail: ReturnType<typeof vi.fn>;
  };
  let processor: NewsletterPrepareProcessor;
  const data = { campaignId: 'c1', generation: 2 };

  beforeEach(() => {
    prepare = {
      prepare: vi.fn(async () => undefined),
      fail: vi.fn(async () => undefined),
    };
    processor = new NewsletterPrepareProcessor(
      prepare as unknown as NewsletterPrepareService
    );
  });

  it('prepares the campaign of the job', async () => {
    await processor.process(jobOf(data));

    expect(prepare.prepare).toHaveBeenCalledWith('c1', 2);
  });

  it('ends a stale job quietly', async () => {
    prepare.prepare.mockRejectedValue(new PrepareStale());

    await expect(processor.process(jobOf(data))).resolves.toBeUndefined();
    expect(prepare.fail).not.toHaveBeenCalled();
  });

  it('fails the campaign at once when the issue cannot be compiled', async () => {
    prepare.prepare.mockRejectedValue(new SnapshotError(['Kaputt', 'Auch']));

    await expect(processor.process(jobOf(data))).rejects.toBeInstanceOf(
      UnrecoverableError
    );
    expect(prepare.fail).toHaveBeenCalledWith('c1', 2, 'Kaputt\nAuch');
  });

  it('retries any other error, and fails the campaign on the last attempt', async () => {
    prepare.prepare.mockRejectedValue(new Error('Datenbank weg'));

    await expect(processor.process(jobOf(data, 0))).rejects.toThrow(
      'Datenbank weg'
    );
    expect(prepare.fail).not.toHaveBeenCalled();

    await expect(processor.process(jobOf(data, 4))).rejects.toThrow(
      'Datenbank weg'
    );
    expect(prepare.fail).toHaveBeenCalledWith('c1', 2, 'Datenbank weg');
  });

  it('fails the campaign when a job fails for good without the processor, e.g. stalled too often', async () => {
    await processor.onFailed(
      jobOf(data, 1),
      new Error('job stalled more than allowable limit')
    );
    expect(prepare.fail).not.toHaveBeenCalled();

    await processor.onFailed(
      jobOf(data, 5),
      new Error('job stalled more than allowable limit')
    );
    expect(prepare.fail).toHaveBeenCalledWith(
      'c1',
      2,
      'job stalled more than allowable limit'
    );
  });
});

describe('NewsletterMailProcessor', () => {
  let mails: { deliver: ReturnType<typeof vi.fn> };
  let processor: NewsletterMailProcessor;
  let rateLimit: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mails = { deliver: vi.fn(async () => 'done') };
    processor = new NewsletterMailProcessor(
      mails as unknown as NewsletterMailService
    );
    rateLimit = vi.fn(async () => undefined);
    Object.defineProperty(processor, 'worker', { value: { rateLimit } });
  });

  it('delivers the row, telling the service whether this is the last attempt', async () => {
    await processor.process(jobOf({ deliveryId: 'd1' }, 0));
    await processor.process(jobOf({ deliveryId: 'd1' }, 4));

    expect(mails.deliver.mock.calls).toEqual([
      ['d1', { lastAttempt: false }],
      ['d1', { lastAttempt: true }],
    ]);
  });

  it('holds the whole queue for a minute when the relay throttles', async () => {
    mails.deliver.mockResolvedValue('throttled');

    const error = await processor
      .process(jobOf({ deliveryId: 'd1' }))
      .catch(e => e);

    expect(rateLimit).toHaveBeenCalledWith(60_000);
    expect(error.name).toBe(Worker.RateLimitError().name);
  });
});

describe('NewsletterEvidenceProcessor', () => {
  it("records the clicked evidence of the job's delivery", async () => {
    const tracking = { recordClickEvidence: vi.fn(async () => true) };
    const processor = new NewsletterEvidenceProcessor(
      tracking as unknown as NewsletterTrackingService
    );

    await processor.process({
      data: { deliveryId: 'd1' },
    } as Job<EvidenceJobData>);

    expect(tracking.recordClickEvidence).toHaveBeenCalledWith('d1');
  });
});

describe('newsletterProcessors', () => {
  it('binds the processors to their queues, the mail one at the relay rate', () => {
    const [prepare, mail, evidence] = newsletterProcessors({
      ratePerHour: 1000,
    });

    expect(Reflect.getMetadata('bullmq:processor_metadata', evidence)).toEqual({
      name: NEWSLETTER_EVIDENCE_QUEUE,
    });

    expect(Reflect.getMetadata('bullmq:processor_metadata', prepare)).toEqual({
      name: NEWSLETTER_PREPARE_QUEUE,
    });
    expect(Reflect.getMetadata('bullmq:processor_metadata', mail)).toEqual({
      name: NEWSLETTER_MAIL_QUEUE,
    });
    expect(Reflect.getMetadata('bullmq:worker_metadata', mail)).toEqual({
      concurrency: 5,
      limiter: { max: 1, duration: 3600 },
    });
  });
});
