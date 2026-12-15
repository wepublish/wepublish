import { DistributedCounters } from '@wepublish/dragonfly/api';
import { McpRateLimiter } from './mcp-rate-limiter';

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
