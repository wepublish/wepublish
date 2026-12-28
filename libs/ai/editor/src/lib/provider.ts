import type { EditorialAgentProviderFragment } from '@wepublish/editor/api';

/** The integration that answers: the chosen one, else the first that can. */
export const answeringProvider = (
  providers: readonly EditorialAgentProviderFragment[],
  chosenId: string | null | undefined
): EditorialAgentProviderFragment | undefined => {
  const provider =
    providers.find(({ id }) => id === chosenId) ??
    providers.find(({ configured }) => configured);

  return provider?.configured ? provider : undefined;
};
