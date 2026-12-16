import { DistributedCounters } from '@wepublish/dragonfly/api';
import { MAX_LOCAL_KEYS, McpRateLimiter } from './mcp-rate-limiter';

const counters = (
  result: Awaited<ReturnType<DistributedCounters['increment']>>
) =>
  ({
    increment: vi.fn().mockResolvedValue(result),
  }) as unknown as DistributedCounters;

describe('McpRateLimiter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows up to the limit per minute in this process', async () => {
    const limiter = new McpRateLimiter(counters({ status: 'not-configured' }));

    const answers = [];
    for (let i = 0; i < 4; i++) {
      answers.push(await limiter.allow('ip-a', 3));
    }

    expect(answers).toEqual([true, true, true, false]);
    await expect(limiter.allow('ip-b', 3)).resolves.toBe(true);
  });

  it('starts over after a minute', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
    const limiter = new McpRateLimiter(counters({ status: 'not-configured' }));

    await limiter.allow('ip-a', 1);
    expect(await limiter.allow('ip-a', 1)).toBe(false);

    vi.setSystemTime(new Date('2026-12-15T10:01:01Z'));
    expect(await limiter.allow('ip-a', 1)).toBe(true);
  });

  it('counts across replicas when Dragonfly is there', async () => {
    const limiter = new McpRateLimiter(
      counters({ status: 'counted', count: 4 })
    );

    await expect(limiter.allow('ip-a', 3)).resolves.toBe(false);
  });

  it('starts the shared count over every minute, also while requests keep coming', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
    // as DistributedCounters does: every count renews the expiry, so a name
    // that is counted at least once a minute never starts over
    const counts = new Map<string, number>();
    const shared = {
      increment: vi.fn(async (name: string) => {
        counts.set(name, (counts.get(name) ?? 0) + 1);

        return { status: 'counted', count: counts.get(name) };
      }),
    } as unknown as DistributedCounters;
    const limiter = new McpRateLimiter(shared);
    const answers = [];

    for (let i = 0; i < 9; i++) {
      answers.push(await limiter.allow('mcp:ada', 3));
      vi.setSystemTime(Date.now() + 20_000);
    }

    expect(answers).toEqual(Array(9).fill(true));
  });

  describe('with more keys than it tracks', () => {
    const fill = async (limiter: McpRateLimiter, kind: string) => {
      for (let i = 0; i < MAX_LOCAL_KEYS; i++) {
        await limiter.allow(`${kind}:${i}`, 2);
      }
    };

    it('counts the keys past the limit together, and the tracked ones on their own', async () => {
      const shared = counters({ status: 'not-configured' });
      const limiter = new McpRateLimiter(shared);
      await fill(limiter, 'oauth');

      const answers = [];
      for (const key of ['oauth:new-1', 'oauth:new-2', 'oauth:new-3']) {
        answers.push(await limiter.allow(key, 2));
      }

      expect(answers).toEqual([true, true, false]);
      await expect(limiter.allow('oauth:0', 2)).resolves.toBe(true);

      const [first, second] = vi.mocked(shared.increment).mock.calls.slice(-4);
      expect(first[0]).toBe(second[0]);
    });

    it('keeps the kinds apart: addresses cannot use up the room of signed-in users', async () => {
      const limiter = new McpRateLimiter(
        counters({ status: 'not-configured' })
      );
      await fill(limiter, 'oauth');
      await limiter.allow('oauth:new-1', 1);

      await expect(limiter.allow('mcp:ada', 1)).resolves.toBe(true);
      await expect(limiter.allow('mcp:grace', 1)).resolves.toBe(true);
    });

    it('tracks new keys again once the old ones are over', async () => {
      vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
      const limiter = new McpRateLimiter(
        counters({ status: 'not-configured' })
      );
      await fill(limiter, 'oauth');

      vi.setSystemTime(new Date('2026-12-15T10:01:01Z'));

      await expect(limiter.allow('oauth:new-1', 1)).resolves.toBe(true);
      await expect(limiter.allow('oauth:new-2', 1)).resolves.toBe(true);
    });

    it('does not look through all its keys on every request', async () => {
      vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
      const limiter = new McpRateLimiter(
        counters({ status: 'not-configured' })
      );
      await fill(limiter, 'oauth');

      const scans = vi.spyOn(Map.prototype, Symbol.iterator);

      try {
        for (let i = 0; i < 50; i++) {
          await limiter.allow(`oauth:new-${i}`, 2);
        }

        expect(scans.mock.calls.length).toBeLessThan(5);
      } finally {
        scans.mockRestore();
      }
    });
  });

  it('keeps answering when Dragonfly is down', async () => {
    const failing = {
      increment: vi.fn().mockRejectedValue(new Error('down')),
    } as unknown as DistributedCounters;

    await expect(new McpRateLimiter(failing).allow('ip-a', 3)).resolves.toBe(
      true
    );
  });

  it('never hands the raw key to Dragonfly', async () => {
    const shared = counters({ status: 'counted', count: 1 });

    await new McpRateLimiter(shared).allow('oauth:203.0.113.7', 3);

    expect(
      JSON.stringify(vi.mocked(shared.increment).mock.calls)
    ).not.toContain('203.0.113.7');
  });
});
