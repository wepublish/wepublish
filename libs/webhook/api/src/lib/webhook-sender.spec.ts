import type { Mock } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { WebhookEndpoints, Webhooks } from '@nestjs/webhooks';
import { FeaturesService } from '@wepublish/features/api';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { PERSONAL_DATA_TENANT } from './webhook-config';
import { SUBSCRIPTIONS_CACHE_MS, WebhookSender } from './webhook-sender';

const data = {
  userId: 'user-1',
  origin: 'signup' as const,
  createdAt: '2026-12-08T09:30:00.000Z',
};
const user = { firstName: 'Ada', name: 'Lovelace', email: 'ada@example.test' };
const endpoint = (change: Record<string, unknown> = {}) => ({
  id: 'ep_1',
  tenant: null,
  eventTypes: ['user.created'],
  enabled: true,
  ...change,
});

describe('WebhookSender', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let sender: WebhookSender;
  let dispatch: Mock;
  let notify: Mock;
  let list: Mock;
  let transaction: Mock;
  let findUser: Mock;
  let enabled: boolean;
  const tx = { the: 'transaction' };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));

    enabled = true;
    dispatch = vi.fn().mockResolvedValue([]);
    notify = vi.fn();
    list = vi.fn().mockResolvedValue([endpoint()]);
    transaction = vi.fn(async (work: (tx: unknown) => unknown) => work(tx));
    findUser = vi.fn().mockResolvedValue(user);
    sender = new WebhookSender(
      {
        $transaction: transaction,
        user: { findUnique: findUser },
      } as unknown as PrismaClient,
      { dispatch, notify } as unknown as Webhooks,
      { list } as unknown as WebhookEndpoints,
      { isEnabled: async () => enabled } as unknown as FeaturesService
    );
  });

  afterEach(() => vi.useRealTimers());

  const messages = () => dispatch.mock.calls[0][1];

  it('writes the message to the outbox in a transaction of its own and wakes the worker', async () => {
    await sender.dispatch('user.created', data);

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(tx, [{ type: 'user.created', data }]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(transaction.mock.invocationCallOrder[0]).toBeLessThan(
      notify.mock.invocationCallOrder[0]
    );
  });

  it('does nothing while the feature is off', async () => {
    enabled = false;

    await sender.dispatch('user.created', data);

    expect(list).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['there is no endpoint', []],
    ['no endpoint wants the type', [endpoint({ eventTypes: ['page.gone'] })]],
    ['the only endpoint is switched off', [endpoint({ enabled: false })]],
  ])('writes nothing when %s', async (_, endpoints) => {
    list.mockResolvedValue(endpoints);

    await sender.dispatch('user.created', data);

    expect(transaction).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('counts an endpoint that subscribes to every type', async () => {
    list.mockResolvedValue([endpoint({ eventTypes: ['*'] })]);

    await sender.dispatch('user.created', data);

    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  describe('the dedupe key', () => {
    it('becomes the message id, in the letters the package accepts', async () => {
      await sender.dispatch('user.created', data, {
        dedupeKey: 'user.created:user-1',
      });

      expect(messages()[0].id).toMatch(/^msg_[0-9a-f]{64}$/);
    });

    it('gives the same id for the same key and another for another key', async () => {
      await sender.dispatch('user.created', data, { dedupeKey: 'a:1' });
      await sender.dispatch('user.created', data, { dedupeKey: 'a:1' });
      await sender.dispatch('user.created', data, { dedupeKey: 'a:2' });

      const [first, second, third] = dispatch.mock.calls.map(
        call => call[1][0].id
      );

      expect(second).toBe(first);
      expect(third).not.toBe(first);
    });

    it('lets the package choose the id when there is no key', async () => {
      await sender.dispatch('user.created', data);

      expect(messages()[0]).not.toHaveProperty('id');
    });

    // The outbox refuses a second message with the id of one it still holds.
    it('is quiet when the fact was reported before', async () => {
      transaction.mockRejectedValue(
        Object.assign(
          new Error(
            'Raw query failed. Code: `23505`. Message: `duplicate key value violates unique constraint "messages_id_key"`'
          ),
          { code: 'P2010' }
        )
      );

      await expect(
        sender.dispatch('user.created', data, { dedupeKey: 'a:1' })
      ).resolves.toBeUndefined();
      expect(notify).not.toHaveBeenCalled();
    });
  });

  describe('endpoints that asked for personal data', () => {
    const personal = endpoint({ id: 'ep_2', tenant: PERSONAL_DATA_TENANT });

    it('get a message of their own with the name and email of the user', async () => {
      list.mockResolvedValue([endpoint(), personal]);

      await sender.dispatch('user.created', data, { dedupeKey: 'a:1' });

      expect(messages()).toEqual([
        { id: expect.any(String), type: 'user.created', data },
        {
          id: expect.any(String),
          type: 'user.created',
          tenant: PERSONAL_DATA_TENANT,
          data: { ...data, user },
        },
      ]);
      expect(messages()[0].id).not.toBe(messages()[1].id);
      expect(findUser).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: { firstName: true, name: true, email: true },
      });
    });

    it('are the only ones written for when nobody else listens', async () => {
      list.mockResolvedValue([personal]);

      await sender.dispatch('user.created', data);

      expect(messages()).toEqual([
        {
          type: 'user.created',
          tenant: PERSONAL_DATA_TENANT,
          data: { ...data, user },
        },
      ]);
    });

    it('do not make anyone read the user when none of them listens', async () => {
      await sender.dispatch('user.created', data);

      expect(findUser).not.toHaveBeenCalled();
    });
  });

  it('never throws: a payload that does not fit the catalogue is logged and dropped', async () => {
    await expect(
      sender.dispatch('user.created', { userId: 'user-1' } as never)
    ).resolves.toBeUndefined();

    expect(transaction).not.toHaveBeenCalled();
  });

  it('never throws when the database is away', async () => {
    transaction.mockRejectedValue(new Error('connection lost'));

    await expect(
      sender.dispatch('user.created', data)
    ).resolves.toBeUndefined();
  });

  it('remembers who listens for ten seconds, unless told to forget', async () => {
    await sender.dispatch('user.created', data);
    await sender.dispatch('user.created', data);

    expect(list).toHaveBeenCalledTimes(1);

    sender.forgetSubscriptions();
    await sender.dispatch('user.created', data);

    expect(list).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.now() + SUBSCRIPTIONS_CACHE_MS + 1);
    await sender.dispatch('user.created', data);

    expect(list).toHaveBeenCalledTimes(3);
  });
});
