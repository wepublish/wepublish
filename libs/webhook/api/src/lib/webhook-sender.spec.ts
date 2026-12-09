import { FeaturesService } from '@wepublish/features/api';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { Webhook as Verifier } from 'standardwebhooks';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookHttpClient, WebhookHttpResponse } from './webhook-http-client';
import { WebhookNotifier } from './webhook-notifier';
import { WebhookSecrets } from './webhook-secrets';
import {
  FAILING_ENDPOINT_DISABLED_AFTER_MS,
  MAX_CONCURRENT_PER_ENDPOINT,
  WebhookSender,
} from './webhook-sender';

const SECRET = 'whsec_c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0c2VjcmV0MTI=';
const OLD_SECRET = 'whsec_b2xkb2xkb2xkb2xkb2xkb2xkb2xkb2xkb2xkb2xkb2w=';
const NOW = new Date('2026-12-08T10:00:00.000Z');

const ok: WebhookHttpResponse = { status: 200, body: 'ok' };
const answer = (status: number): WebhookHttpResponse => ({
  status,
  body: `answer ${status}`,
});

const data = {
  userId: 'user-1',
  origin: 'signup' as const,
  createdAt: '2026-12-08T09:59:00.000Z',
};

describe('WebhookSender', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let db: FakeWebhookPrisma;
  let post: ReturnType<typeof vi.fn>;
  let check: ReturnType<typeof vi.fn>;
  let forget: ReturnType<typeof vi.fn>;
  let notifier: { [key in keyof WebhookNotifier]: ReturnType<typeof vi.fn> };
  let enabled: boolean;
  let sender: WebhookSender;

  const addEndpoint = (row: Record<string, unknown> = {}) =>
    db.webhookEndpoint.add({
      url: 'https://hooks.example.com/in',
      eventTypes: ['user.created'],
      ...row,
    });

  const delivery = (index = 0) => db.webhookDelivery.rows[index];
  const endpoint = (index = 0) => db.webhookEndpoint.rows[index];

  /** Records the event and waits until everything it started was sent. */
  const dispatch = async (
    options: Parameters<WebhookSender['dispatch']>[2] = {}
  ) => {
    await sender.dispatch('user.created', data, options);
    await sender.idle();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    db = new FakeWebhookPrisma();
    post = vi.fn().mockResolvedValue(ok);
    check = vi.fn().mockResolvedValue({ allowed: true });
    forget = vi.fn();
    notifier = { endpointPaused: vi.fn(), endpointDisabled: vi.fn() };
    enabled = true;
    sender = new WebhookSender(
      db.asPrisma(),
      { post } as unknown as WebhookHttpClient,
      { check, forget } as unknown as WebhookEndpointAccess,
      notifier as unknown as WebhookNotifier,
      {
        encrypt: (plain: string) => `encrypted:${plain}`,
        decrypt: (stored: string) => stored.replace(/^encrypted:/, ''),
      } as WebhookSecrets,
      { isEnabled: async () => enabled } as unknown as FeaturesService
    );
  });

  afterEach(() => vi.useRealTimers());

  describe('who gets a message', () => {
    it('sends to every active endpoint that subscribes to the type', async () => {
      const subscribed = addEndpoint();
      addEndpoint({ eventTypes: ['article.published'] });

      await dispatch({ subject: { type: 'user', id: 'user-1' } });

      expect(db.webhookEvent.rows).toEqual([
        expect.objectContaining({
          type: 'user.created',
          payload: data,
          subjectType: 'user',
          subjectId: 'user-1',
        }),
      ]);
      expect(db.webhookDelivery.rows).toEqual([
        expect.objectContaining({
          eventId: db.webhookEvent.rows[0].id,
          endpointId: subscribed.id,
          status: 'delivered',
        }),
      ]);
      expect(post).toHaveBeenCalledTimes(1);
    });

    it('records nothing while nobody subscribes to the type', async () => {
      addEndpoint({ eventTypes: ['article.published'] });

      await dispatch();

      expect(db.webhookEvent.rows).toEqual([]);
      expect(post).not.toHaveBeenCalled();
    });

    it.each(['paused', 'disabled'])(
      'sends nothing to a %s endpoint and keeps nothing for it',
      async status => {
        addEndpoint({ status });

        await dispatch();

        expect(db.webhookEvent.rows).toEqual([]);
        expect(db.webhookDelivery.rows).toEqual([]);
        expect(post).not.toHaveBeenCalled();
      }
    );

    it('records and sends nothing while the feature is off', async () => {
      addEndpoint();
      enabled = false;

      await dispatch();

      expect(db.webhookEvent.rows).toEqual([]);
      expect(post).not.toHaveBeenCalled();
    });

    it('sends a fact once, however often it is reported', async () => {
      addEndpoint();

      await dispatch({ dedupeKey: 'user.created:user-1' });
      await dispatch({ dedupeKey: 'user.created:user-1' });

      expect(db.webhookEvent.rows).toHaveLength(1);
      expect(post).toHaveBeenCalledTimes(1);
    });

    it('refuses data that does not fit the event, and never throws', async () => {
      addEndpoint();

      await expect(
        sender.dispatch('user.created', { ...data, email: 'a@b.c' } as never)
      ).resolves.toBeUndefined();
      await sender.idle();

      expect(db.webhookEvent.rows).toEqual([]);
      expect(post).not.toHaveBeenCalled();
    });

    it('picks up an endpoint created in this process at once', async () => {
      await dispatch();
      addEndpoint();

      await dispatch();
      expect(post).not.toHaveBeenCalled();

      sender.forgetSubscriptions();
      await dispatch();
      expect(post).toHaveBeenCalledTimes(1);
    });
  });

  describe('the request', () => {
    it('is signed, carries the event id as message id, and is logged', async () => {
      addEndpoint();

      await dispatch();

      const [url, headers, body] = post.mock.calls[0];
      const eventId = db.webhookEvent.rows[0].id;

      expect(url).toBe('https://hooks.example.com/in');
      expect(headers['webhook-id']).toBe(`msg_${eventId}`);
      expect(JSON.parse(body)).toEqual({
        type: 'user.created',
        timestamp: NOW.toISOString(),
        data,
      });
      expect(() => new Verifier(SECRET).verify(body, headers)).not.toThrow();
      expect(db.webhookAttempt.rows).toEqual([
        expect.objectContaining({
          deliveryId: delivery().id,
          startedAt: NOW,
          responseStatus: 200,
          responseBody: 'ok',
          error: null,
        }),
      ]);
      expect(endpoint().lastSuccessAt).toEqual(NOW);
    });

    it('is signed with both secrets while a rotation overlaps', async () => {
      addEndpoint({
        previousSecret: `encrypted:${OLD_SECRET}`,
        previousSecretExpiresAt: new Date(NOW.getTime() + 60_000),
      });

      await dispatch();

      const [, headers, body] = post.mock.calls[0];

      expect(() => new Verifier(SECRET).verify(body, headers)).not.toThrow();
      expect(() =>
        new Verifier(OLD_SECRET).verify(body, headers)
      ).not.toThrow();
    });

    it('adds name and email only for an endpoint that asked for them', async () => {
      db.user.add({
        id: 'user-1',
        firstName: 'Ada',
        name: 'Lovelace',
        email: 'ada@example.test',
        password: 'hash',
      });
      addEndpoint({ includePersonalData: true });
      addEndpoint();

      await dispatch();

      const bodies = post.mock.calls.map(([, , body]) => JSON.parse(body).data);

      expect(bodies).toEqual(
        expect.arrayContaining([
          {
            ...data,
            user: {
              firstName: 'Ada',
              name: 'Lovelace',
              email: 'ada@example.test',
            },
          },
          data,
        ])
      );
      expect(db.webhookEvent.rows[0].payload).toEqual(data);
    });
  });

  describe('a failed send', () => {
    it.each([
      ['an error answer', () => post.mockResolvedValue(answer(500)), 500, null],
      [
        'no answer in time',
        () => post.mockRejectedValue(new Error('The request timed out.')),
        null,
        'The request timed out.',
      ],
    ])(
      'after %s is logged as failed and not sent again',
      async (_what, fail, status, error) => {
        addEndpoint();
        fail();

        await dispatch();

        expect(post).toHaveBeenCalledTimes(1);
        expect(delivery().status).toBe('failed');
        expect(db.webhookAttempt.rows).toEqual([
          expect.objectContaining({ responseStatus: status, error }),
        ]);
        expect(endpoint()).toMatchObject({
          status: 'active',
          failingSince: NOW,
        });
      }
    );

    it('does not keep the next message from going out', async () => {
      addEndpoint();
      post.mockResolvedValueOnce(answer(503)).mockResolvedValueOnce(ok);

      await dispatch();
      await dispatch();

      expect(db.webhookDelivery.rows.map(({ status }) => status)).toEqual([
        'failed',
        'delivered',
      ]);
      expect(endpoint().failingSince).toBeNull();
    });

    it('switches an endpoint off that answers 410 Gone', async () => {
      addEndpoint();
      post.mockResolvedValue(answer(410));

      await dispatch();

      expect(endpoint()).toMatchObject({
        status: 'disabled',
        statusReason: expect.stringContaining('410'),
      });
      expect(notifier.endpointDisabled).toHaveBeenCalledTimes(1);

      await dispatch();
      expect(post).toHaveBeenCalledTimes(1);
    });

    it('switches an endpoint off that has failed for five days', async () => {
      addEndpoint({
        failingSince: new Date(
          NOW.getTime() - FAILING_ENDPOINT_DISABLED_AFTER_MS - 1
        ),
      });
      post.mockResolvedValue(answer(500));

      await dispatch();

      expect(endpoint().status).toBe('disabled');
      expect(notifier.endpointDisabled).toHaveBeenCalledTimes(1);
    });

    it('keeps an endpoint that has failed for less than five days', async () => {
      addEndpoint({
        failingSince: new Date(
          NOW.getTime() - FAILING_ENDPOINT_DISABLED_AFTER_MS + 60_000
        ),
      });
      post.mockResolvedValue(answer(500));

      await dispatch();

      expect(endpoint().status).toBe('active');
      expect(notifier.endpointDisabled).not.toHaveBeenCalled();
    });
  });

  describe('an endpoint whose creator may no longer read the data', () => {
    it('is paused, gets nothing, and its owner is told once', async () => {
      addEndpoint();
      check.mockResolvedValue({ allowed: false, reason: 'No permission.' });

      await dispatch();
      await dispatch();

      expect(post).not.toHaveBeenCalled();
      expect(db.webhookDelivery.rows).toEqual([]);
      expect(endpoint()).toMatchObject({
        status: 'paused',
        statusReason: 'No permission.',
      });
      expect(notifier.endpointPaused).toHaveBeenCalledTimes(1);
    });

    it('does not keep other endpoints from getting the message', async () => {
      const refused = addEndpoint();
      addEndpoint();
      check.mockImplementation(async ({ id }) =>
        id === refused.id ?
          { allowed: false, reason: 'No permission.' }
        : { allowed: true }
      );

      await dispatch();

      expect(post).toHaveBeenCalledTimes(1);
    });
  });

  describe('load', () => {
    it('does not wait for the receiver: dispatch returns while the request is open', async () => {
      addEndpoint();
      let answerNow = (_response: WebhookHttpResponse) => undefined as void;
      post.mockReturnValue(
        new Promise<WebhookHttpResponse>(resolve => {
          answerNow = resolve;
        })
      );

      await sender.dispatch('user.created', data);

      expect(delivery().status).toBe('pending');

      answerNow(ok);
      await sender.idle();

      expect(delivery().status).toBe('delivered');
    });

    it('keeps at most four requests to one endpoint open at a time', async () => {
      addEndpoint();
      let open = 0;
      let most = 0;
      post.mockImplementation(async () => {
        most = Math.max(most, ++open);
        await new Promise(resolve => setImmediate(resolve));
        open--;

        return ok;
      });

      await Promise.all(
        Array.from({ length: 12 }, () => sender.dispatch('user.created', data))
      );
      await sender.idle();

      expect(post).toHaveBeenCalledTimes(12);
      expect(most).toBe(MAX_CONCURRENT_PER_ENDPOINT);
    });

    it('lets what is on its way finish when the application stops', async () => {
      addEndpoint();
      post.mockImplementation(async () => {
        await new Promise(resolve => setImmediate(resolve));

        return ok;
      });

      await sender.dispatch('user.created', data);
      await sender.onModuleDestroy();

      expect(delivery().status).toBe('delivered');
    });
  });

  describe('sending a logged delivery again', () => {
    it('sends it with the message id it had and adds an attempt', async () => {
      addEndpoint();
      post.mockResolvedValueOnce(answer(500)).mockResolvedValueOnce(ok);
      await dispatch();

      await sender.resend(delivery().id);
      await sender.idle();

      const ids = post.mock.calls.map(([, headers]) => headers['webhook-id']);

      expect(ids[0]).toBe(ids[1]);
      expect(db.webhookAttempt.rows).toHaveLength(2);
      expect(delivery().status).toBe('delivered');
    });
  });
});
