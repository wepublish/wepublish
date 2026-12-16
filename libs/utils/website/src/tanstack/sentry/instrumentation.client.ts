import type { Event, StreamedSpanJSON } from '@sentry/core';
import type * as SentryTypes from '@sentry/tanstackstart-react';
import {
  getBaseConfig,
  getBrowserDenyUrls,
  getBrowserIgnoreErrors,
  getBrowserTracePropagationTargets,
  setCommonTags,
} from '@wepublish/utils';

import { isEditorPath } from '../editor-host';
import {
  scrubBreadcrumb,
  scrubEvent,
  scrubRecordingEvent,
  scrubSpan,
} from './scrub';

export type RouterLike = Parameters<
  typeof SentryTypes.tanstackRouterBrowserTracingIntegration
>[0];

/**
 * The browser half resolves `@sentry/tanstackstart-react` to its client build:
 * `@sentry/react` plus an `init` that knows about Start's router and server
 * functions. Same reasoning as `instrumentation.ts` — one package, one client,
 * whichever side the module ends up on.
 */
export const registerSentryClient = async (router: RouterLike) => {
  if (!process.env.SENTRY_DSN) {
    return;
  }

  const baseConfig = getBaseConfig();
  const inEditor = () => isEditorPath(router.state.location.pathname);

  // One client per document, so events from the mounted editor are told apart here.
  const editorAware = <T extends Event>(event: T): T => {
    if (inEditor()) {
      event.tags = { ...event.tags, component: 'editor' };
    }

    return scrubEvent(event);
  };

  const editorAwareSpan = (span: StreamedSpanJSON) => {
    if (inEditor()) {
      span.attributes['component'] = 'editor';
    }

    return scrubSpan(baseConfig.beforeSendSpan(span));
  };

  try {
    const Sentry = await import('@sentry/tanstackstart-react');

    Sentry.init({
      ...baseConfig,
      tracePropagationTargets: getBrowserTracePropagationTargets(),
      denyUrls: getBrowserDenyUrls(),
      ignoreErrors: getBrowserIgnoreErrors(),
      integrations: [
        Sentry.tanstackRouterBrowserTracingIntegration(router),
        Sentry.replayIntegration({
          maskAllText: false,
          blockAllMedia: false,
          maskAllInputs: true,
          beforeAddRecordingEvent: scrubRecordingEvent,
        }),
        Sentry.browserProfilingIntegration(),
        Sentry.graphqlClientIntegration({ endpoints: [/.*/] }),
      ],
      profileLifecycle: 'trace',
      profileSessionSampleRate:
        process.env.APP_ENVIRONMENT === 'production' ? 0.1 : 1.0,
      replaysSessionSampleRate: 0.1,
      replaysOnErrorSampleRate: 1.0,
      beforeSend: editorAware,
      beforeSendSpan: editorAwareSpan,
      beforeBreadcrumb: scrubBreadcrumb,
    });

    setCommonTags(Sentry, 'tanstack-client');
  } catch (error) {
    console.error('[sentry] client registration failed, continuing', error);
  }
};
