import type { Integration } from '@sentry/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const init = vi.hoisted(() => vi.fn());

vi.mock('@sentry/nestjs', () => ({
  init,
  setTag: vi.fn(),
  prismaIntegration: () => ({ name: 'Prisma' }),
}));

vi.mock('@sentry/profiling-node', () => ({
  nodeProfilingIntegration: () => ({ name: 'ProfilingNode' }),
}));

const eventLoopBlockIntegration = vi.hoisted(() =>
  vi.fn(() => ({ name: 'EventLoopBlock' }))
);

vi.mock('@sentry/node-native', () => ({ eventLoopBlockIntegration }));

const initOptions = async () => {
  await import('./instrumentation');

  return init.mock.calls.at(-1)?.[0] ?? {};
};

describe('nestjs sentry instrumentation', () => {
  beforeEach(() => {
    vi.resetModules();
    init.mockClear();
  });

  it('adds profiling, prisma and event-loop block detection, and drops the redis key spans', async () => {
    const { integrations } = await initOptions();
    const resolved = (
      integrations as (defaults: Integration[]) => Integration[]
    )([{ name: 'Http' }, { name: 'Redis' }] as Integration[]);

    expect(resolved.map(integration => integration.name)).toEqual([
      'Http',
      'ProfilingNode',
      'Prisma',
      'EventLoopBlock',
    ]);
  });

  // The watcher thread sends these events itself, so the scope's app_name tag
  // from setCommonTags never reaches them. Booting (schema build) blocks once,
  // so the default of one event per hour would leave none for real blocks.
  it('tags event-loop blocks with the app name and allows ten an hour', async () => {
    vi.stubEnv('APP_NAME', 'eenews');
    const { integrations } = await initOptions();
    (integrations as (defaults: Integration[]) => Integration[])([]);

    expect(eventLoopBlockIntegration).toHaveBeenCalledWith({
      staticTags: { app_name: 'eenews' },
      maxEventsPerHour: 10,
    });
    vi.unstubAllEnvs();
  });

  // `profilesSampleRate` was removed in @sentry/node 11; profiling is now
  // driven by a session sample rate plus a lifecycle.
  it('configures profiling through the session options', async () => {
    const options = await initOptions();

    expect(options).not.toHaveProperty('profilesSampleRate');
    expect(options.profileLifecycle).toBe('trace');
    expect(options.profileSessionSampleRate).toBe(1.0);
  });
});
