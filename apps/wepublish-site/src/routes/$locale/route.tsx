import { createFileRoute } from '@tanstack/react-router';
import { toLocale } from '@wepublish/tenant/wepublish-site';
import {
  bailOutNotFound,
  FourOhFourPage,
} from '@wepublish/utils/website/tanstack';

import { notFoundHead } from '../../integration/default-head';

// Every page path starts with its locale (see locale-rewrite.ts); anything else here is a 404.
export const Route = createFileRoute('/$locale')({
  beforeLoad: async ({ context, params }) => {
    const locale = toLocale(params.locale);

    if (!locale) {
      return bailOutNotFound(context);
    }

    return { locale };
  },
  head: notFoundHead,
  notFoundComponent: FourOhFourPage,
});
