import { Queue } from 'bullmq';
import { mailWorkerOptions, prepareJobId } from './newsletter-queue.constants';
import { NewsletterQueues } from './newsletter-queues';

const fakeQueue = (jobs: Record<string, { state: string }> = {}) => ({
  add: vi.fn(async () => ({})),
  addBulk: vi.fn(async (list: unknown[]) => list),
  getJob: vi.fn(async (id: string) =>
    jobs[id] ?
      {
        id,
        getState: vi.fn(async () => jobs[id].state),
        remove: vi.fn(async () => undefined),
      }
    : undefined
  ),
  getBackend: () => ({
    client: Promise.resolve({ runCommand: vi.fn(async () => 'PONG') }),
  }),
});

describe('mailWorkerOptions', () => {
  it('spreads the hour evenly: one mail every 3.6 s at 1000 an hour', () => {
    expect(mailWorkerOptions(1000)).toEqual({
      concurrency: 5,
      limiter: { max: 1, duration: 3600 },
    });
    expect(mailWorkerOptions(7).limiter.duration).toBe(514286);
  });
});

describe('prepareJobId', () => {
  it('carries the generation, without the colon BullMQ refuses', () => {
    expect(prepareJobId('c-1', 3)).toBe('prepare-c-1-3');
  });
});

describe('NewsletterQueues', () => {
  const setup = (jobs: Record<string, { state: string }> = {}) => {
    const prepare = fakeQueue(jobs);
    const mail = fakeQueue(jobs);
    const evidence = fakeQueue(jobs);
    const queues = new NewsletterQueues(
      prepare as unknown as Queue,
      mail as unknown as Queue,
      evidence as unknown as Queue
    );

    return { prepare, mail, evidence, queues };
  };

  it('adds the click evidence two minutes late, one job per delivery', async () => {
    const { evidence, queues } = setup();

    await queues.addEvidence('d-1');

    expect(evidence.add).toHaveBeenCalledWith(
      'evidence',
      { deliveryId: 'd-1' },
      expect.objectContaining({ jobId: 'evidence-d-1', delay: 120_000 })
    );
  });

  it('drops the click evidence quietly without the queue', async () => {
    await expect(new NewsletterQueues().addEvidence('d-1')).resolves.toBe(
      undefined
    );
  });

  it('is unavailable without the queues', async () => {
    const queues = new NewsletterQueues();

    expect(queues.available).toBe(false);
    await expect(queues.status()).resolves.toBe('not-configured');
    await expect(queues.addPrepare('c-1', 1, 0)).rejects.toThrow(
      'Die Versandwarteschlange ist nicht eingerichtet'
    );
  });

  it('adds the prepare job delayed to the schedule, with ids only', async () => {
    const { prepare, queues } = setup();

    await queues.addPrepare('c-1', 2, 60_000);

    expect(prepare.add).toHaveBeenCalledWith(
      'prepare',
      { campaignId: 'c-1', generation: 2 },
      expect.objectContaining({
        jobId: 'prepare-c-1-2',
        delay: 60_000,
        attempts: 5,
      })
    );
  });

  it('adds one mail job per delivery, in chunks of 1000, keyed by the delivery', async () => {
    const { mail, queues } = setup();
    const ids = Array.from({ length: 2500 }, (_, i) => `d-${i}`);

    await queues.addMails(ids);

    expect(mail.addBulk).toHaveBeenCalledTimes(3);
    expect(mail.addBulk.mock.calls[0][0]).toHaveLength(1000);
    expect(mail.addBulk.mock.calls[2][0]).toHaveLength(500);
    expect(mail.addBulk.mock.calls[0][0][0]).toEqual({
      name: 'mail',
      data: { deliveryId: 'd-0' },
      opts: expect.objectContaining({ jobId: 'd-0' }),
    });
  });

  it('reads a job as missing, or by its state', async () => {
    const { queues } = setup({ 'd-1': { state: 'active' } });

    await expect(queues.mailJobState('d-1')).resolves.toBe('active');
    await expect(queues.mailJobState('d-2')).resolves.toBe('missing');
  });

  it('removes a prepare job only while it waits', async () => {
    const { prepare, queues } = setup({
      'prepare-c-1-1': { state: 'delayed' },
      'prepare-c-2-1': { state: 'active' },
    });

    await expect(queues.removePrepare('c-1', 1)).resolves.toBe(true);
    await expect(queues.removePrepare('c-2', 1)).resolves.toBe(false);
    await expect(queues.removePrepare('c-3', 1)).resolves.toBe(false);
    expect(prepare.getJob).toHaveBeenCalledWith('prepare-c-1-1');
  });

  it('reports the Redis it reaches', async () => {
    const { queues } = setup();

    await expect(queues.status()).resolves.toBe('reachable');
  });
});
