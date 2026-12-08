import { Prisma } from '@prisma/client';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { WebhookDispatcher } from './webhook-dispatcher.service';
import { SUBSCRIPTIONS_CACHE_MS, WebhookEmitter } from './webhook-emitter';

const data = {
  userId: 'user-1',
  origin: 'signup',
  createdAt: '2026-12-08T09:30:00.000Z',
} as const;

describe('WebhookEmitter', () => {
  // These specs provoke errors on purpose; keep them out of the output.
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let db: FakeWebhookPrisma;
  let dispatcher: { kick: ReturnType<typeof vi.fn> };
  let emitter: WebhookEmitter;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));

    db = new FakeWebhookPrisma();
    dispatcher = { kick: vi.fn() };
    emitter = new WebhookEmitter(
      db.asPrisma(),
      dispatcher as unknown as WebhookDispatcher
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('records the event when an endpoint subscribes to its type', async () => {
    db.webhookEndpoint.add({ eventTypes: ['user.created'] });

    await emitter.emit('user.created', data, {
      subject: { type: 'user', id: 'user-1' },
      dedupeKey: 'user.created:user-1',
    });

    expect(db.webhookEvent.rows).toEqual([
      expect.objectContaining({
        type: 'user.created',
        payload: data,
        subjectType: 'user',
        subjectId: 'user-1',
        dedupeKey: 'user.created:user-1',
        availableAt: new Date('2026-12-08T10:00:00Z'),
      }),
    ]);
  });

  it('records nothing while no endpoint subscribes to the type', async () => {
    db.webhookEndpoint.add({ eventTypes: ['article.published'] });

    await emitter.emit('user.created', data);

    expect(db.webhookEvent.rows).toEqual([]);
    expect(dispatcher.kick).not.toHaveBeenCalled();
  });

  // A paused endpoint keeps its events for a later replay, a disabled one
  // does not want them at all.
  it('records for a paused endpoint but not for a disabled one', async () => {
    db.webhookEndpoint.add({
      eventTypes: ['user.created'],
      status: 'disabled',
    });

    await emitter.emit('user.created', data);
    expect(db.webhookEvent.rows).toHaveLength(0);

    db.webhookEndpoint.add({ eventTypes: ['user.created'], status: 'paused' });
    emitter.forgetSubscriptions();

    await emitter.emit('user.created', data);
    expect(db.webhookEvent.rows).toHaveLength(1);
  });

  it('asks the database who subscribes only once in a short while', async () => {
    const findMany = vi.spyOn(db.webhookEndpoint, 'findMany');

    await emitter.emit('user.created', data);
    await emitter.emit('user.created', data);
    expect(findMany).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + SUBSCRIPTIONS_CACHE_MS + 1);
    await emitter.emit('user.created', data);
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('treats a repeated dedupe key as a silent no-op', async () => {
    db.webhookEndpoint.add({ eventTypes: ['user.created'] });

    await emitter.emit('user.created', data, { dedupeKey: 'user.created:1' });
    await expect(
      emitter.emit('user.created', data, { dedupeKey: 'user.created:1' })
    ).resolves.toBeUndefined();

    expect(db.webhookEvent.rows).toHaveLength(1);
  });

  it('wakes the dispatcher for an event that is due now', async () => {
    db.webhookEndpoint.add({ eventTypes: ['user.created'] });

    await emitter.emit('user.created', data);

    expect(dispatcher.kick).toHaveBeenCalledTimes(1);
  });

  it('keeps a scheduled event until it is due and does not wake the dispatcher', async () => {
    db.webhookEndpoint.add({ eventTypes: ['user.created'] });
    const availableAt = new Date('2026-12-24T18:00:00Z');

    await emitter.emit('user.created', data, { availableAt });

    expect(db.webhookEvent.rows[0].availableAt).toEqual(availableAt);
    expect(dispatcher.kick).not.toHaveBeenCalled();
  });

  describe('never fails the business action', () => {
    it('when the data does not fit the catalogue', async () => {
      db.webhookEndpoint.add({ eventTypes: ['user.created'] });

      await expect(
        emitter.emit('user.created', {
          ...data,
          email: 'reader@example.com',
        } as never)
      ).resolves.toBeUndefined();

      expect(db.webhookEvent.rows).toEqual([]);
    });

    it('when the database refuses the write', async () => {
      db.webhookEndpoint.add({ eventTypes: ['user.created'] });
      vi.spyOn(db.webhookEvent, 'createMany').mockRejectedValue(
        new Error('connection lost')
      );

      await expect(emitter.emit('user.created', data)).resolves.toBeUndefined();
    });

    it('when the subscriptions cannot be read', async () => {
      vi.spyOn(db.webhookEndpoint, 'findMany').mockRejectedValue(
        new Error('connection lost')
      );

      await expect(emitter.emit('user.created', data)).resolves.toBeUndefined();
    });
  });

  describe('inside a transaction', () => {
    it('writes through the transaction and leaves the dispatcher alone: the row is not committed yet', async () => {
      db.webhookEndpoint.add({ eventTypes: ['user.created'] });
      const tx = new FakeWebhookPrisma();

      await emitter.emit('user.created', data, {
        tx: tx as unknown as Prisma.TransactionClient,
      });

      expect(tx.webhookEvent.rows).toHaveLength(1);
      expect(db.webhookEvent.rows).toHaveLength(0);
      expect(dispatcher.kick).not.toHaveBeenCalled();
    });

    // The caller chose to make the event part of its transaction, so a
    // failed write has to roll the business action back with it.
    it('lets a failed write reach the caller', async () => {
      db.webhookEndpoint.add({ eventTypes: ['user.created'] });
      const tx = new FakeWebhookPrisma();
      vi.spyOn(tx.webhookEvent, 'createMany').mockRejectedValue(
        new Error('connection lost')
      );

      await expect(
        emitter.emit('user.created', data, {
          tx: tx as unknown as Prisma.TransactionClient,
        })
      ).rejects.toThrow('connection lost');
    });
  });
});
