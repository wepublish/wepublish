import handler, { createServerEntry } from '@tanstack/react-start/server-entry';
import { withPageCache } from '@wepublish/utils/website/tanstack/page-cache';
import {
  captureServerError,
  wrapFetchWithSentry,
} from '@wepublish/utils/website/tanstack/sentry';
import { withEmotionExtraction } from '@wepublish/utils/website/tanstack/server';

const cached = withPageCache(withEmotionExtraction(handler.fetch));

// Sentry outermost: its trace meta tags are per request and must not be stored with a cached page.
export default createServerEntry(
  wrapFetchWithSentry({
    fetch: async (...args: Parameters<typeof cached>) => {
      try {
        return await cached(...args);
      } catch (error) {
        captureServerError(error);
        throw error;
      }
    },
  })
);
