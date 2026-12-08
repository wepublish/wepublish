import * as Sentry from '@sentry/nestjs';
import { eventLoopBlockIntegration } from '@sentry/node-native';
import { nodeProfilingIntegration } from '@sentry/profiling-node';

import {
  getServerConfig,
  setCommonTags,
  withoutKeySpans,
} from '@wepublish/utils';

Sentry.init({
  ...getServerConfig(),
  integrations: defaults => [
    ...withoutKeySpans(defaults),
    nodeProfilingIntegration(),
    Sentry.prismaIntegration(),
    eventLoopBlockIntegration(),
  ],
  // `profilesSampleRate` was removed in Sentry 11.
  profileLifecycle: 'trace',
  profileSessionSampleRate:
    process.env.APP_ENVIRONMENT === 'production' ? 0.05 : 1.0,
});

setCommonTags(Sentry, 'nestjs');
