import { DistributedCounters } from '@wepublish/dragonfly/api';
import { FakeDragonfly } from '@wepublish/dragonfly/api/testing';
import {
  McpRateLimiter,
  RETRY_AFTER_SECONDS,
  rateLimitAddress,
  SOON_RETRY_AFTER_SECONDS,
} from './mcp-rate-limiter';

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

  it('starts over every minute across replicas too, however steady the use', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
    const limiter = new McpRateLimiter(
      new DistributedCounters(new FakeDragonfly())
    );
    const answers = [];

    for (let second = 0; second < 600; second += 10) {
      vi.setSystemTime(new Date(Date.UTC(2026, 11, 15, 10, 0, second)));
      answers.push(await limiter.allow('ip-a', 8));
    }

    expect(answers).not.toContain(false);
  });

  it('forgets old keys, so addresses that never come back take no memory', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-15T10:00:00Z') });
    const limiter = new McpRateLimiter(counters({ status: 'not-configured' }));

    for (let i = 0; i < 50; i++) {
      await limiter.allow(`ip-${i}`, 1);
    }
    expect(limiter.size).toBe(50);

    vi.setSystemTime(new Date('2026-12-15T10:02:00Z'));
    await limiter.allow('ip-new', 1);
    expect(limiter.size).toBe(1);
  });

  it('counts across replicas when Dragonfly is there', async () => {
    const limiter = new McpRateLimiter(
      counters({ status: 'counted', count: 4 })
    );

    await expect(limiter.allow('ip-a', 3)).resolves.toBe(false);
  });

  it('keeps answering when Dragonfly is down', async () => {
    const failing = {
      increment: vi.fn().mockRejectedValue(new Error('down')),
    } as unknown as DistributedCounters;

    await expect(new McpRateLimiter(failing).allow('ip-a', 3)).resolves.toBe(
      true
    );
  });

  it('counts only in this process when asked to, also with Dragonfly there', async () => {
    const shared = counters({ status: 'counted', count: 1000 });
    const limiter = new McpRateLimiter(shared);
    const answers = [];

    for (let i = 0; i < 3; i++) {
      answers.push(await limiter.allow('mcp-total', 2, { shared: false }));
    }

    expect(answers).toEqual([true, true, false]);
    expect(shared.increment).not.toHaveBeenCalled();
  });

  it('asks to come back soon after a limit for everyone, later after one per person', () => {
    expect(RETRY_AFTER_SECONDS).toBe(60);
    expect(SOON_RETRY_AFTER_SECONDS).toBe(10);
  });

  it('never hands the raw key to Dragonfly', async () => {
    const shared = counters({ status: 'counted', count: 1 });

    await new McpRateLimiter(shared).allow('oauth:203.0.113.7', 3);

    expect(
      JSON.stringify(vi.mocked(shared.increment).mock.calls)
    ).not.toContain('203.0.113.7');
  });
});

describe('rateLimitAddress', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '203.0.113.7'],
    ['2001:db8:1:2:aaaa::1', '2001:db8:1:2'],
    ['2001:db8:1:2:bbbb:cccc:dddd:1', '2001:db8:1:2'],
    ['2001:0db8:0001:0002::9', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
  ])('counts %s as %s', (address, key) => {
    expect(
      rateLimitAddress({
        headers: {},
        socket: { remoteAddress: address },
      } as never)
    ).toBe(key);
  });
});
