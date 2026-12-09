import { Injectable, SetMetadata } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { WebhookSender } from './webhook-sender';
import { Webhook, WebhookContext } from './webhook.decorator';

type Account = { id: string; createdAt: Date };

const account: Account = {
  id: 'user-1',
  createdAt: new Date('2026-12-08T09:30:00.000Z'),
};

const prisma = { marker: 'prisma' } as unknown as PrismaClient;

const createdEvent = ({
  result,
  args,
}: WebhookContext<[string, 'signup' | 'staff'], Account>) => ({
  userId: result.id,
  origin: args[1],
  createdAt: result.createdAt.toISOString(),
});

@Injectable()
class Accounts {
  calls: string[] = [];
  fail = false;

  @Webhook('user.created', createdEvent)
  async create(_email: string, _origin: 'signup' | 'staff'): Promise<Account> {
    this.calls.push('create');

    if (this.fail) {
      throw new Error('email already in use');
    }

    return account;
  }

  @Webhook('user.created', {
    after: ({ result }: WebhookContext<[string], Account | null>) =>
      result && {
        userId: result.id,
        origin: 'staff' as const,
        createdAt: result.createdAt.toISOString(),
      },
    dedupeKey: data => `user.created:${data.userId}`,
    subject: data => ({ type: 'user', id: data.userId }),
  })
  async maybeCreate(email: string): Promise<Account | null> {
    return email ? account : null;
  }

  @Webhook('user.created', {
    before: async ({ self, args }: WebhookContext<[string]>) => {
      (self as Accounts).calls.push(`before ${args[0]}`);

      return { was: 'guest' };
    },
    after: ({
      before,
      result,
    }: WebhookContext<[string], Account, { was: string }>) => ({
      userId: `${result.id}-${before.was}`,
      origin: 'signup' as const,
      createdAt: result.createdAt.toISOString(),
    }),
  })
  async upgrade(_id: string): Promise<Account> {
    this.calls.push('upgrade');

    return account;
  }

  @Webhook('user.created', {
    before: () => {
      throw new Error('could not read the state before');
    },
    after: () => ({
      userId: 'never',
      origin: 'signup' as const,
      createdAt: '2026-12-08T09:30:00.000Z',
    }),
  })
  async brokenBefore(): Promise<string> {
    return 'done';
  }

  @Webhook('user.created', () => {
    throw new Error('could not build the payload');
  })
  async brokenAfter(): Promise<string> {
    return 'done';
  }

  @Webhook('user.created', createdEvent)
  @SetMetadata('kept', 'yes')
  async annotated(_email: string, _origin: 'signup' | 'staff') {
    return account;
  }

  async createTwo() {
    await this.create('a@example.test', 'staff');
    await this.create('b@example.test', 'staff');
  }
}

const build = async (sender: unknown) => {
  const module = await Test.createTestingModule({
    providers: [
      Accounts,
      ...(sender ? [{ provide: WebhookSender, useValue: sender }] : []),
    ],
  }).compile();

  return module.get(Accounts);
};

/** Lets the work the decorator started and did not wait for finish. */
const settle = () => new Promise(resolve => setImmediate(resolve));

describe('@Webhook', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let dispatch: ReturnType<typeof vi.fn>;
  let accounts: Accounts;

  beforeEach(async () => {
    dispatch = vi.fn().mockResolvedValue(undefined);
    accounts = await build({ dispatch, prisma });
  });

  it('sends what the hook makes of the method’s result and arguments', async () => {
    await expect(accounts.create('a@example.test', 'staff')).resolves.toBe(
      account
    );
    await settle();

    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith(
      'user.created',
      {
        userId: 'user-1',
        origin: 'staff',
        createdAt: '2026-12-08T09:30:00.000Z',
      },
      {}
    );
  });

  it('does not wait for the webhook: the method returns while it is still being sent', async () => {
    let finish = () => undefined as void;
    dispatch.mockReturnValue(
      new Promise<void>(resolve => {
        finish = resolve;
      })
    );

    await expect(accounts.create('a@example.test', 'signup')).resolves.toBe(
      account
    );

    finish();
  });

  it('sends nothing when the method throws', async () => {
    accounts.fail = true;

    await expect(accounts.create('a@example.test', 'signup')).rejects.toThrow(
      'email already in use'
    );
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('sends nothing when the hook returns null', async () => {
    await accounts.maybeCreate('');
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('names the fact and its subject from the payload', async () => {
    await accounts.maybeCreate('a@example.test');
    await settle();

    expect(dispatch).toHaveBeenCalledWith(
      'user.created',
      expect.objectContaining({ userId: 'user-1' }),
      {
        dedupeKey: 'user.created:user-1',
        subject: { type: 'user', id: 'user-1' },
      }
    );
  });

  it('reads the state before the method runs and hands it to the hook after', async () => {
    await accounts.upgrade('user-1');
    await settle();

    expect(accounts.calls).toEqual(['before user-1', 'upgrade']);
    expect(dispatch).toHaveBeenCalledWith(
      'user.created',
      expect.objectContaining({ userId: 'user-1-guest' }),
      {}
    );
  });

  it('gives the hooks the database client of the sender', async () => {
    const seen: unknown[] = [];

    @Injectable()
    class Reader {
      @Webhook('user.created', {
        before: ({ prisma: client }) => {
          seen.push(client);
        },
        after: ({ prisma: client }) => {
          seen.push(client);

          return null;
        },
      })
      async read() {
        return 1;
      }
    }

    const module = await Test.createTestingModule({
      providers: [Reader, { provide: WebhookSender, useValue: { prisma } }],
    }).compile();

    await module.get(Reader).read();
    await settle();

    expect(seen).toEqual([prisma, prisma]);
  });

  it('runs the method and sends nothing when the state before cannot be read', async () => {
    await expect(accounts.brokenBefore()).resolves.toBe('done');
    await settle();

    expect(dispatch).not.toHaveBeenCalled();
  });

  it('never fails the method over a hook or a sender that throws', async () => {
    await expect(accounts.brokenAfter()).resolves.toBe('done');

    dispatch.mockRejectedValue(new Error('database is down'));
    await expect(accounts.create('a@example.test', 'signup')).resolves.toBe(
      account
    );
    await settle();
  });

  it('fires for calls a class makes to its own methods', async () => {
    await accounts.createTwo();
    await settle();

    expect(dispatch).toHaveBeenCalledTimes(2);
  });

  it('keeps what other decorators wrote on the method', () => {
    expect(Reflect.getMetadata('kept', accounts.annotated)).toBe('yes');
  });

  it('does nothing in a class that was built without a sender', async () => {
    const byHand = new Accounts();
    const withoutModule = await build(null);

    await expect(byHand.create('a@example.test', 'signup')).resolves.toBe(
      account
    );
    await expect(
      withoutModule.create('a@example.test', 'signup')
    ).resolves.toBe(account);
  });

  // Checked by `tsc -p libs/webhook/api/tsconfig.spec.json`, not by Vitest.
  it('is typed: the payload follows from the event type, the hook from the method', () => {
    class Typed {
      // @ts-expect-error the payload of user.created has no field "name"
      @Webhook('user.created', () => ({ name: 'Ada' }))
      async wrongPayload() {
        return account;
      }

      // @ts-expect-error the method returns an Account, not a number
      @Webhook('user.created', ({ result }: WebhookContext<[], number>) =>
        result > 0 ? null : null
      )
      async wrongResult() {
        return account;
      }

      // @ts-expect-error the method takes a string, not a number
      @Webhook('user.created', ({ args }: WebhookContext<[number]>) =>
        args[0] > 0 ? null : null
      )
      async wrongArguments(_id: string) {
        return account;
      }
    }

    expect(Typed).toBeDefined();
  });
});
