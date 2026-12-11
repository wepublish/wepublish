import { createServerFn } from '@tanstack/react-start';
import { getPublicEnv } from '@wepublish/utils/website/tanstack/server';

export const getPublicEnvFn = createServerFn({ method: 'GET' }).handler(
  async () => {
    return getPublicEnv();
  }
);
