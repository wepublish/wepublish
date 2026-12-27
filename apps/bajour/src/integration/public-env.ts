import { createServerFn } from '@tanstack/react-start';
import { getPublicEnv } from '@wepublish/utils/website/tanstack/server';

export const getPublicEnvFn = createServerFn({ method: 'GET' }).handler(
  async () => ({
    ...getPublicEnv(),
    MAILCHIMP_POPUP_SCRIPT_URL: process.env.MAILCHIMP_POPUP_SCRIPT_URL ?? '',
  })
);
