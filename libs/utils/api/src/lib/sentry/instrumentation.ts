import * as Sentry from '@sentry/nestjs';
import { eventLoopBlockIntegration } from '@sentry/node-native';
import { nodeProfilingIntegration } from '@sentry/profiling-node';

import { setCommonTags, withoutKeySpans } from '@wepublish/utils';
import { getApiConfig } from './api-config';

Sentry.init({
  ...getApiConfig(),
  integrations: defaults => [
    ...withoutKeySpans(defaults),
    nodeProfilingIntegration(),
    Sentry.prismaIntegration(),
    // Its events come from a worker thread and miss the scope's tags. Booting
    // blocks once (schema build), so one event an hour would leave none.
    eventLoopBlockIntegration({
      staticTags: { app_name: process.env.APP_NAME },
      maxEventsPerHour: 10,
    }),
  ],
  // `profilesSampleRate` was removed in Sentry 11.
  profileLifecycle: 'trace',
  profileSessionSampleRate:
    process.env.APP_ENVIRONMENT === 'production' ? 0.05 : 1.0,
});

setCommonTags(Sentry, 'nestjs');
