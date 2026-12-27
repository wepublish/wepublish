import { createServerFn } from '@tanstack/react-start';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import { PageDocument } from '@wepublish/website/api';

// pages/signup.tsx prefetched the login page, not a signup one.
export const loadSignup = createServerFn({ method: 'GET' }).handler(
  async () => ({
    apollo: await runContentQueries(async client => {
      await client.query({ query: PageDocument, variables: { slug: 'login' } });
    }),
  })
);
