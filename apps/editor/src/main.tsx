import * as Sentry from '@sentry/react';
import { getSettings } from '@wepublish/editor/api';
import { captureWepublishLoginResult, EditorRoot } from '@wepublish/editor/app';
import {
  scrubBreadcrumb,
  scrubEvent,
  scrubRecordingEvent,
  scrubSpan,
} from '@wepublish/utils/website/tanstack/sentry/scrub';
import { createRoot } from 'react-dom/client';

import { ElementID } from './shared/elementID';

captureWepublishLoginResult();

const { sentryDSN, apiURL, appName, appEnvironment } = getSettings();

if (sentryDSN) {
  const apiEndpoint = `${apiURL}/v1`;

  Sentry.init({
    dsn: sentryDSN,
    environment: appEnvironment,
    release: process.env.APP_RELEASE_ID,
    tracePropagationTargets: [/^\//, apiEndpoint],
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({
        maskAllText: false,
        blockAllMedia: false,
        maskAllInputs: true,
        beforeAddRecordingEvent: scrubRecordingEvent,
      }),
      Sentry.graphqlClientIntegration({ endpoints: [apiEndpoint] }),
    ],
    tracesSampleRate: 1.0,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    beforeSend: scrubEvent,
    beforeSendSpan: scrubSpan,
    beforeBreadcrumb: scrubBreadcrumb,
  });

  Sentry.setTag('app_name', appName);
  Sentry.setTag('component', 'editor');
}

createRoot(document.getElementById(ElementID.ReactRoot)!).render(
  <EditorRoot basename="/" />
);
