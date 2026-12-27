const clientOptions = vi.hoisted(() => [] as unknown[]);
const poolOptions = vi.hoisted(() => [] as { options?: string }[]);

vi.mock('@prisma/client', () => ({
  PrismaClient: class {
    constructor(options: unknown) {
      clientOptions.push(options);
    }
  },
}));

vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class {
    constructor(options: { options?: string }) {
      poolOptions.push(options);
    }
  },
}));

import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  beforeEach(() => {
    clientOptions.length = 0;
    poolOptions.length = 0;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const sessionOptions = () => {
    new PrismaService();

    return poolOptions[0].options;
  };

  it.each([undefined, ''])(
    'sets no statement timeout unless asked, since PgBouncer refuses the option, and keeps the time zone UTC when DATABASE_STATEMENT_TIMEOUT_MS is %j',
    value => {
      vi.stubEnv('DATABASE_STATEMENT_TIMEOUT_MS', value);

      expect(sessionOptions()).toBe('-c timezone=UTC');
    }
  );

  it('takes the statement timeout from DATABASE_STATEMENT_TIMEOUT_MS', () => {
    vi.stubEnv('DATABASE_STATEMENT_TIMEOUT_MS', '15000');

    expect(sessionOptions()).toBe('-c timezone=UTC -c statement_timeout=15000');
  });

  it('takes the longest statement timeout Postgres accepts', () => {
    vi.stubEnv('DATABASE_STATEMENT_TIMEOUT_MS', '2147483647');

    expect(sessionOptions()).toBe(
      '-c timezone=UTC -c statement_timeout=2147483647'
    );
  });

  it.each(['0', 'off', '60s', '-1', '2147483648'])(
    'sets no statement timeout when DATABASE_STATEMENT_TIMEOUT_MS is %j',
    value => {
      vi.stubEnv('DATABASE_STATEMENT_TIMEOUT_MS', value);

      expect(sessionOptions()).toBe('-c timezone=UTC');
    }
  );

  // A user row read anywhere, nested relations included, carries none of
  // its secrets unless the query asks for them by name.
  it('leaves the password hash, the TOTP secret and the email-change token hash out of every user query', () => {
    new PrismaService();

    expect(clientOptions[0]).toMatchObject({
      omit: {
        user: {
          password: true,
          totpSecret: true,
          pendingEmailTokenHash: true,
        },
      },
    });
  });
});
