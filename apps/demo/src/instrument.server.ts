import { registerSentry } from '@wepublish/utils/website/tanstack/sentry';

// Loaded through `node --import`: Sentry.init must run before the server bundle is evaluated.
await registerSentry();
