import * as Sentry from '@sentry/tanstackstart-react';

import { registerSentryClient } from './instrumentation.client';

vi.mock('@sentry/tanstackstart-react', () => ({
  init: vi.fn(),
  setTag: vi.fn(),
  tanstackRouterBrowserTracingIntegration: vi.fn(),
  replayIntegration: vi.fn((options: unknown) => options),
  browserProfilingIntegration: vi.fn(),
  graphqlClientIntegration: vi.fn(),
}));

const GRANT = 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ1In0.c2lnbmF0dXJl';

const span = (attributes: Record<string, unknown>) => ({
  trace_id: 't',
  span_id: 's',
  name: '/editor/$',
  start_timestamp: 0,
  status: 'ok' as const,
  is_segment: true,
  attributes,
});

const optionsAt = async (pathname: string) => {
  vi.mocked(Sentry.init).mockClear();
  await registerSentryClient({ state: { location: { pathname } } });

  const options = vi.mocked(Sentry.init).mock.lastCall?.[0];
  expect(options).toBeDefined();

  return options as NonNullable<typeof options>;
};

describe('the browser Sentry client', () => {
  beforeEach(() => {
    vi.stubEnv('SENTRY_DSN', 'https://key@sentry.example/1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('tags what happens inside the mounted editor', async () => {
    const { beforeSend, beforeSendSpan } = await optionsAt('/editor/articles');

    expect(
      beforeSend?.({ type: undefined, tags: { app_name: 'site' } }, {})
    ).toMatchObject({ tags: { app_name: 'site', component: 'editor' } });
    expect(beforeSendSpan?.(span({}))).toMatchObject({
      attributes: { component: 'editor' },
    });
  });

  // Sentry 11 streams spans by default and skips beforeSendTransaction then.
  it('scrubs spans in beforeSendSpan, the hook streamed spans go through', async () => {
    vi.stubEnv('APP_NAME', 'site');
    const { beforeSendSpan, beforeSendTransaction } = await optionsAt(
      `/editor/login/jwt/${GRANT}`
    );

    expect(beforeSendTransaction).toBeUndefined();
    expect(
      beforeSendSpan?.(
        span({
          'url.full': `https://site.ch/editor/login/jwt/${GRANT}`,
          'params._splat': `login/jwt/${GRANT}`,
          'url.path.parameter.*': `login/jwt/${GRANT}`,
        })
      )
    ).toMatchObject({
      attributes: {
        app_name: 'site',
        'url.full': 'https://site.ch/editor/login/jwt/[redacted]',
        'params._splat': 'login/jwt/[redacted]',
        'url.path.parameter.*': 'login/jwt/[redacted]',
      },
    });
  });

  it('leaves the component of website spans alone', async () => {
    const { beforeSendSpan } = await optionsAt('/a/some-article');

    expect(beforeSendSpan?.(span({}))).not.toHaveProperty(
      'attributes.component'
    );
  });

  it('leaves the component of website events alone', async () => {
    const { beforeSend } = await optionsAt('/a/some-article');

    expect(beforeSend?.({ type: undefined }, {})).not.toHaveProperty(
      'tags.component'
    );
  });

  it('keeps editor login secrets out of events, breadcrumbs and replays', async () => {
    const { beforeSend, beforeBreadcrumb, integrations } = await optionsAt(
      `/editor/login/jwt/${GRANT}`
    );
    const replay = (integrations as unknown[]).find(
      integration =>
        !!integration &&
        typeof integration === 'object' &&
        'beforeAddRecordingEvent' in integration
    ) as { beforeAddRecordingEvent: (event: unknown) => unknown };

    expect(
      beforeSend?.(
        {
          type: undefined,
          request: { url: `https://site.ch/editor/login/jwt/${GRANT}` },
        },
        {}
      )
    ).toMatchObject({
      request: { url: 'https://site.ch/editor/login/jwt/[redacted]' },
    });
    expect(
      beforeBreadcrumb?.({ data: { to: `/editor/login/jwt/${GRANT}` } })
    ).toEqual({ data: { to: '/editor/login/jwt/[redacted]' } });
    expect(
      replay.beforeAddRecordingEvent({
        data: { href: `https://editor-site.ch/login/wepublish#code=secret` },
      })
    ).toEqual({ data: { href: 'https://editor-site.ch/login/wepublish' } });
  });
});
