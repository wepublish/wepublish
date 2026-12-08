import { ConfigService } from '@nestjs/config';
import { DistributedCounters } from '@wepublish/dragonfly/api';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { Webhook } from 'standardwebhooks';
import { OutgoingRequestRefusedError } from './outgoing-request-guard';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import {
  FAILING_ENDPOINT_DISABLED_AFTER_MS,
  STALLED_AFTER_MS,
  WebhookDeliveryExecutor,
} from './webhook-delivery-executor';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookHttpClient, WebhookHttpResponse } from './webhook-http-client';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookSecrets } from './webhook-secrets';

const SECRET = 'whsec_c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0MTI=';
const OLD_SECRET = 'whsec_b2xkb2xkb2xkb2xkb2xkb2xkb2xkb2xkb2xkb2xkb2w=';
const NOW = new Date('2026-12-08T10:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const ok: WebhookHttpResponse = { status: 200, body: 'ok', retryAfter: null };
const answer = (
  status: number,
  retryAfter: string | null = null
): WebhookHttpResponse => ({ status, body: `answer ${status}`, retryAfter });

describe('WebhookDeliveryExecutor', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let db: FakeWebhookPrisma;
  let post: ReturnType<typeof vi.fn>;
  let check: ReturnType<typeof vi.fn>;
  let increment: ReturnType<typeof vi.fn>;
  let notifier: { [key in keyof WebhookNotifier]: ReturnType<typeof vi.fn> };
  let env: Record<string, string>;

  const createExecutor = () =>
    new WebhookDeliveryExecutor(
      db.asPrisma(),
      { post } as unknown as WebhookHttpClient,
      { check, forget: vi.fn() } as unknown as WebhookEndpointAccess,
      { increment } as unknown as DistributedCounters,
      notifier as unknown as WebhookNotifier,
      {
        encrypt: (plain: string) => `encrypted:${plain}`,
        decrypt: (stored: string) => stored.replace(/^encrypted:/, ''),
      } as WebhookSecrets,
      { get: (key: string) => env[key] } as unknown as ConfigService,
      () => 0
    );

  let executor: WebhookDeliveryExecutor;

  const addEvent = (row: Record<string, unknown> = {}) =>
    db.webhookEvent.add({
      type: 'user.created',
      payload: {
        userId: 'user-1',
        origin: 'signup',
        createdAt: '2026-12-08T09:59:00.000Z',
      },
      createdAt: new Date('2026-12-08T09:59:00.000Z'),
      availableAt: new Date('2026-12-08T09:59:00.000Z'),
      ...row,
    });

  const addEndpoint = (row: Record<string, unknown> = {}) =>
    db.webhookEndpoint.add({
      url: 'https://hooks.example.com/in',
      eventTypes: ['user.created'],
      ...row,
    });

  const delivery = (index = 0) => db.webhookDelivery.rows[index];
  const endpoint = (index = 0) => db.webhookEndpoint.rows[index];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    db = new FakeWebhookPrisma();
    post = vi.fn().mockResolvedValue(ok);
    check = vi.fn().mockResolvedValue({ allowed: true });
    increment = vi.fn().mockResolvedValue({ status: 'not-configured' });
    notifier = {
      endpointPaused: vi.fn(),
      endpointDisabled: vi.fn(),
      deliveryExhausted: vi.fn(),
    };
    env = {};
    executor = createExecutor();
  });

  afterEach(() => vi.useRealTimers());

  describe('fan-out', () => {
    it('creates one delivery per endpoint that subscribes to the type', async () => {
      const event = addEvent();
      const subscribed = addEndpoint();
      addEndpoint({ eventTypes: ['article.published'] });

      await executor.fanOut();

      expect(db.webhookDelivery.rows).toEqual([
        expect.objectContaining({
          eventId: event.id,
          endpointId: subscribed.id,
          status: 'pending',
          nextAttemptAt: NOW,
        }),
      ]);
      expect(db.webhookEvent.rows[0].fannedOutAt).toEqual(NOW);
    });

    it('holds the delivery for a paused endpoint and skips a disabled one', async () => {
      addEvent();
      const paused = addEndpoint({ status: 'paused' });
      addEndpoint({ status: 'disabled' });

      await executor.fanOut();

      expect(db.webhookDelivery.rows).toEqual([
        expect.objectContaining({
          endpointId: paused.id,
          status: 'held',
          nextAttemptAt: null,
        }),
      ]);
    });

    it('leaves an event that is not due yet', async () => {
      addEvent({ availableAt: new Date('2026-12-24T18:00:00Z') });
      addEndpoint();

      await expect(executor.fanOut()).resolves.toBe(0);

      expect(db.webhookDelivery.rows).toEqual([]);
      expect(db.webhookEvent.rows[0].fannedOutAt).toBeNull();
    });

    it('does not fan an event out twice', async () => {
      addEvent();
      addEndpoint();

      await executor.fanOut();
      await executor.fanOut();

      expect(db.webhookDelivery.rows).toHaveLength(1);
    });

    it('fans an event out once when two replicas run at the same moment', async () => {
      addEvent();
      addEndpoint();
      const other = createExecutor();

      const counts = await Promise.all([executor.fanOut(), other.fanOut()]);

      expect(db.webhookDelivery.rows).toHaveLength(1);
      expect(counts.sort()).toEqual([0, 1]);
    });
  });

  describe('sending', () => {
    beforeEach(async () => {
      addEvent();
      addEndpoint();
      await executor.fanOut();
    });

    it('posts the message to the endpoint and marks it delivered', async () => {
      await expect(executor.sendDue()).resolves.toBe(1);

      expect(post).toHaveBeenCalledTimes(1);
      const [url, , body] = post.mock.calls[0];
      expect(url).toBe('https://hooks.example.com/in');
      expect(JSON.parse(body)).toEqual({
        type: 'user.created',
        timestamp: '2026-12-08T09:59:00.000Z',
        data: {
          userId: 'user-1',
          origin: 'signup',
          createdAt: '2026-12-08T09:59:00.000Z',
        },
      });
      expect(delivery()).toMatchObject({
        status: 'delivered',
        attemptCount: 1,
        nextAttemptAt: null,
        claimedAt: null,
      });
      expect(endpoint()).toMatchObject({
        lastSuccessAt: NOW,
        failingSince: null,
      });
    });

    it('signs the exact body it sends, verifiable with the reference library', async () => {
      await executor.sendDue();

      const [, headers, body] = post.mock.calls[0];

      expect(headers['webhook-id']).toBe(`msg_${db.webhookEvent.rows[0].id}`);
      expect(new Webhook(SECRET).verify(body, headers)).toBeTruthy();
    });

    it('records every attempt', async () => {
      await executor.sendDue();

      expect(db.webhookAttempt.rows).toEqual([
        expect.objectContaining({
          deliveryId: delivery().id,
          startedAt: NOW,
          durationMs: expect.any(Number),
          responseStatus: 200,
          responseBody: 'ok',
          error: null,
        }),
      ]);
    });

    it('sends nothing twice', async () => {
      await executor.sendDue();
      await executor.sendDue();

      expect(post).toHaveBeenCalledTimes(1);
    });

    it('sends a delivery once when two replicas pick it up at the same moment', async () => {
      const other = createExecutor();

      await Promise.all([executor.sendDue(), other.sendDue()]);

      expect(post).toHaveBeenCalledTimes(1);
      expect(db.webhookAttempt.rows).toHaveLength(1);
      expect(delivery().attemptCount).toBe(1);
    });

    it('leaves a delivery whose next attempt is not due yet', async () => {
      delivery().nextAttemptAt = new Date(NOW.getTime() + MINUTE);

      await expect(executor.sendDue()).resolves.toBe(0);
      expect(post).not.toHaveBeenCalled();
    });

    describe('during a secret rotation', () => {
      beforeEach(() => {
        endpoint().previousSecret = `encrypted:${OLD_SECRET}`;
      });

      it('signs with both secrets while the old one is still valid', async () => {
        endpoint().previousSecretExpiresAt = new Date(NOW.getTime() + HOUR);

        await executor.sendDue();

        const [, headers, body] = post.mock.calls[0];
        expect(headers['webhook-signature'].split(' ')).toHaveLength(2);
        expect(new Webhook(SECRET).verify(body, headers)).toBeTruthy();
        expect(new Webhook(OLD_SECRET).verify(body, headers)).toBeTruthy();
      });

      it('drops the old secret once it has expired', async () => {
        endpoint().previousSecretExpiresAt = new Date(NOW.getTime() - HOUR);

        await executor.sendDue();

        const [, headers, body] = post.mock.calls[0];
        expect(headers['webhook-signature'].split(' ')).toHaveLength(1);
        expect(() => new Webhook(OLD_SECRET).verify(body, headers)).toThrow();
      });
    });

    describe('personal data', () => {
      beforeEach(() => {
        db.user.add({
          id: 'user-1',
          firstName: 'Ada',
          name: 'Lovelace',
          email: 'ada@example.com',
          password: 'hash',
          note: 'internal',
        });
      });

      it('stays out of the message by default', async () => {
        await executor.sendDue();

        expect(JSON.parse(post.mock.calls[0][2]).data).not.toHaveProperty(
          'user'
        );
      });

      it('adds name and email, and nothing else, for an endpoint that opted in', async () => {
        endpoint().includePersonalData = true;

        await executor.sendDue();

        expect(JSON.parse(post.mock.calls[0][2]).data.user).toEqual({
          firstName: 'Ada',
          name: 'Lovelace',
          email: 'ada@example.com',
        });
      });

      it('sends null when the user is gone by the time the message goes out', async () => {
        endpoint().includePersonalData = true;
        db.user.rows = [];

        await executor.sendDue();

        expect(JSON.parse(post.mock.calls[0][2]).data.user).toBeNull();
      });

      // The outbox stays thin: what was added for one endpoint is not stored.
      it('never writes it to the stored event', async () => {
        endpoint().includePersonalData = true;

        await executor.sendDue();

        expect(db.webhookEvent.rows[0].payload).not.toHaveProperty('user');
      });
    });

    describe('when the receiver fails', () => {
      it.each([500, 404, 302, 400])(
        'retries after an answer of %s, 5 seconds later',
        async status => {
          post.mockResolvedValue(answer(status));

          await executor.sendDue();

          expect(delivery()).toMatchObject({
            status: 'pending',
            attemptCount: 1,
            nextAttemptAt: new Date(NOW.getTime() + 5000),
            claimedAt: null,
          });
          expect(db.webhookAttempt.rows[0]).toMatchObject({
            responseStatus: status,
            responseBody: `answer ${status}`,
          });
        }
      );

      it('retries when the request itself fails, and records why', async () => {
        post.mockRejectedValue(new Error('connect ECONNREFUSED'));

        await executor.sendDue();

        expect(delivery()).toMatchObject({
          status: 'pending',
          attemptCount: 1,
        });
        expect(db.webhookAttempt.rows[0]).toMatchObject({
          responseStatus: null,
          error: 'connect ECONNREFUSED',
        });
      });

      it('records a target the guard refused as a failed attempt', async () => {
        post.mockRejectedValue(
          new OutgoingRequestRefusedError('The host is not a public address.')
        );

        await executor.sendDue();

        expect(db.webhookAttempt.rows[0].error).toBe(
          'The host is not a public address.'
        );
        expect(delivery().status).toBe('pending');
      });

      it('follows the schedule from attempt to attempt', async () => {
        post.mockResolvedValue(answer(500));
        const waits: number[] = [];

        for (let attempt = 1; attempt < 10; attempt++) {
          await executor.sendDue();
          const next = delivery().nextAttemptAt as Date;
          waits.push(next.getTime() - Date.now());
          vi.setSystemTime(next);
        }

        expect(waits).toEqual([
          5000,
          5 * MINUTE,
          30 * MINUTE,
          2 * HOUR,
          5 * HOUR,
          10 * HOUR,
          14 * HOUR,
          20 * HOUR,
          24 * HOUR,
        ]);
      });

      it.each([429, 502, 503, 504])(
        'waits as long as a %s answer asks with Retry-After',
        async status => {
          post.mockResolvedValue(answer(status, '120'));

          await executor.sendDue();

          expect(delivery().nextAttemptAt).toEqual(
            new Date(NOW.getTime() + 2 * MINUTE)
          );
        }
      );

      it('ignores Retry-After on other answers', async () => {
        post.mockResolvedValue(answer(500, '120'));

        await executor.sendDue();

        expect(delivery().nextAttemptAt).toEqual(
          new Date(NOW.getTime() + 5000)
        );
      });

      it('gives up after the tenth attempt and tells the owner', async () => {
        post.mockResolvedValue(answer(500));
        delivery().attemptCount = 9;

        await executor.sendDue();

        expect(delivery()).toMatchObject({
          status: 'failed',
          attemptCount: 10,
          nextAttemptAt: null,
        });
        expect(notifier.deliveryExhausted).toHaveBeenCalledWith(
          expect.objectContaining({ id: endpoint().id }),
          expect.objectContaining({
            deliveryId: delivery().id,
            eventType: 'user.created',
          })
        );
      });

      it('notes when the endpoint started failing, and clears it on the next success', async () => {
        post.mockResolvedValueOnce(answer(500));

        await executor.sendDue();
        expect(endpoint().failingSince).toEqual(NOW);

        vi.setSystemTime(delivery().nextAttemptAt as Date);
        post.mockResolvedValueOnce(answer(500));
        await executor.sendDue();
        expect(endpoint().failingSince).toEqual(NOW);

        vi.setSystemTime(delivery().nextAttemptAt as Date);
        await executor.sendDue();
        expect(endpoint().failingSince).toBeNull();
      });

      it('disables an endpoint that has not succeeded for five days', async () => {
        post.mockResolvedValue(answer(500));
        endpoint().failingSince = new Date(
          NOW.getTime() - FAILING_ENDPOINT_DISABLED_AFTER_MS
        );
        const waiting = db.webhookDelivery.add({
          eventId: addEvent().id,
          endpointId: endpoint().id,
          nextAttemptAt: new Date(NOW.getTime() + HOUR),
        });

        await executor.sendDue();

        expect(endpoint()).toMatchObject({
          status: 'disabled',
          statusReason: expect.stringContaining('5 days'),
        });
        expect(delivery().status).toBe('failed');
        expect(waiting.status).toBe('cancelled');
        expect(notifier.endpointDisabled).toHaveBeenCalledTimes(1);
      });

      it('keeps an endpoint that fails for less than five days', async () => {
        post.mockResolvedValue(answer(500));
        endpoint().failingSince = new Date(
          NOW.getTime() - FAILING_ENDPOINT_DISABLED_AFTER_MS + MINUTE
        );

        await executor.sendDue();

        expect(endpoint().status).toBe('active');
      });
    });

    it('disables the endpoint when the receiver answers 410 Gone', async () => {
      post.mockResolvedValue(answer(410));
      const waiting = db.webhookDelivery.add({
        eventId: addEvent().id,
        endpointId: endpoint().id,
        nextAttemptAt: new Date(NOW.getTime() + HOUR),
      });

      await executor.sendDue();

      expect(endpoint()).toMatchObject({
        status: 'disabled',
        statusReason: expect.stringContaining('410'),
      });
      expect(delivery()).toMatchObject({
        status: 'failed',
        nextAttemptAt: null,
      });
      expect(waiting.status).toBe('cancelled');
      expect(notifier.endpointDisabled).toHaveBeenCalledTimes(1);
    });

    describe('when the creator may no longer read the event', () => {
      beforeEach(() => {
        check.mockResolvedValue({
          allowed: false,
          reason: 'The creator may no longer read users.',
        });
      });

      it('sends nothing, not even a thin payload', async () => {
        await executor.sendDue();

        expect(post).not.toHaveBeenCalled();
        expect(db.webhookAttempt.rows).toEqual([]);
      });

      it('pauses the endpoint with the reason and tells the owner', async () => {
        await executor.sendDue();

        expect(endpoint()).toMatchObject({
          status: 'paused',
          statusReason: 'The creator may no longer read users.',
        });
        expect(notifier.endpointPaused).toHaveBeenCalledWith(
          expect.objectContaining({ id: endpoint().id }),
          'The creator may no longer read users.'
        );
      });

      it('keeps the events for a replay', async () => {
        await executor.sendDue();

        expect(delivery()).toMatchObject({ status: 'held', attemptCount: 0 });
      });

      it('asks with the endpoint and the event type', async () => {
        await executor.sendDue();

        expect(check).toHaveBeenCalledWith(
          expect.objectContaining({ id: endpoint().id, createdById: 'admin' }),
          'user.created'
        );
      });
    });

    it('holds a delivery whose endpoint was paused after the fan-out', async () => {
      endpoint().status = 'paused';

      await executor.sendDue();

      expect(post).not.toHaveBeenCalled();
      expect(delivery().status).toBe('held');
    });

    it('cancels a delivery whose endpoint was disabled after the fan-out', async () => {
      endpoint().status = 'disabled';

      await executor.sendDue();

      expect(post).not.toHaveBeenCalled();
      expect(delivery().status).toBe('cancelled');
    });
  });

  describe('rate limit', () => {
    const addDeliveries = async (count: number) => {
      addEndpoint();
      Array.from({ length: count }, () => addEvent());
      await executor.fanOut();
    };

    it('sends at most ten messages a second to one endpoint and moves the rest to the next second', async () => {
      await addDeliveries(12);

      await expect(executor.sendDue()).resolves.toBe(10);

      expect(post).toHaveBeenCalledTimes(10);
      const waiting = db.webhookDelivery.rows.filter(
        ({ status }) => status === 'pending'
      );
      expect(waiting).toHaveLength(2);
      expect(waiting.map(({ attemptCount }) => attemptCount)).toEqual([0, 0]);
      expect(waiting[0].nextAttemptAt).toEqual(new Date(NOW.getTime() + 1000));

      vi.setSystemTime(NOW.getTime() + 1000);
      await executor.sendDue();
      expect(post).toHaveBeenCalledTimes(12);
    });

    it('takes the limit from WEBHOOK_RATE_LIMIT_PER_SECOND', async () => {
      env['WEBHOOK_RATE_LIMIT_PER_SECOND'] = '3';
      await addDeliveries(5);

      await executor.sendDue();

      expect(post).toHaveBeenCalledTimes(3);
    });

    it('counts per endpoint', async () => {
      env['WEBHOOK_RATE_LIMIT_PER_SECOND'] = '1';
      addEndpoint({ url: 'https://other.example.com/in' });
      await addDeliveries(1);

      await executor.sendDue();

      expect(post).toHaveBeenCalledTimes(2);
    });

    it('counts across replicas through Dragonfly when it is there', async () => {
      env['WEBHOOK_RATE_LIMIT_PER_SECOND'] = '2';
      let shared = 0;
      increment.mockImplementation(async () => ({
        status: 'counted',
        count: ++shared,
      }));
      await addDeliveries(4);
      const other = createExecutor();

      await Promise.all([executor.sendDue(), other.sendDue()]);

      expect(post).toHaveBeenCalledTimes(2);
      expect(increment).toHaveBeenCalledWith(
        expect.stringContaining(endpoint().id),
        expect.any(Number)
      );
    });

    it('falls back to counting locally when Dragonfly is unreachable', async () => {
      env['WEBHOOK_RATE_LIMIT_PER_SECOND'] = '2';
      increment.mockResolvedValue({ status: 'unavailable' });
      await addDeliveries(4);

      await executor.sendDue();

      expect(post).toHaveBeenCalledTimes(2);
    });
  });

  it('sends no more than four messages to one endpoint at the same time', async () => {
    env['WEBHOOK_RATE_LIMIT_PER_SECOND'] = '100';
    addEndpoint();
    Array.from({ length: 10 }, () => addEvent());
    await executor.fanOut();

    let open = 0;
    let most = 0;
    post.mockImplementation(async () => {
      most = Math.max(most, ++open);
      await new Promise(resolve => setImmediate(resolve));
      open--;

      return ok;
    });

    await executor.sendDue();

    expect(post).toHaveBeenCalledTimes(10);
    expect(most).toBe(4);
  });

  // A delivery left in `sending` by the failure is picked up again by
  // `recoverStalled`; the rest of the round must not wait for that.
  it('goes on with the other deliveries when one of them blows up', async () => {
    env['WEBHOOK_RATE_LIMIT_PER_SECOND'] = '100';
    addEndpoint();
    Array.from({ length: 3 }, () => addEvent());
    await executor.fanOut();
    vi.spyOn(db.webhookAttempt, 'create').mockRejectedValueOnce(
      new Error('connection lost')
    );

    await expect(executor.sendDue()).resolves.toBe(2);

    expect(post).toHaveBeenCalledTimes(3);
    expect(db.webhookDelivery.rows.map(({ status }) => status).sort()).toEqual([
      'delivered',
      'delivered',
      'sending',
    ]);
  });

  describe('interrupted sends', () => {
    beforeEach(async () => {
      addEvent();
      addEndpoint();
      await executor.fanOut();
      Object.assign(delivery(), { status: 'sending', attemptCount: 1 });
    });

    it('puts a delivery that has been sending for two minutes back in the queue', async () => {
      delivery().claimedAt = new Date(NOW.getTime() - STALLED_AFTER_MS - 1);

      await executor.recoverStalled();

      expect(delivery()).toMatchObject({
        status: 'pending',
        nextAttemptAt: NOW,
        claimedAt: null,
      });
    });

    it('leaves a delivery that is being sent right now', async () => {
      delivery().claimedAt = new Date(NOW.getTime() - 1000);

      await executor.recoverStalled();

      expect(delivery().status).toBe('sending');
    });
  });

  it('does a whole round in one call: recover, fan out, send', async () => {
    addEvent();
    addEndpoint();

    await expect(executor.runOnce()).resolves.toBe(2);

    expect(delivery().status).toBe('delivered');
    await expect(executor.runOnce()).resolves.toBe(0);
  });
});
