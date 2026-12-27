import { createFileRoute } from '@tanstack/react-router';
import { ContentWidthProvider } from '@wepublish/content/website';
import { PageContainer } from '@wepublish/page/website';
import { usePageLocale } from '@wepublish/tenant/wepublish-site';
import {
  mergeApolloCache,
  pageJsonLd,
} from '@wepublish/utils/website/tanstack';
import { LinkContext } from '@wepublish/website/builder';

import {
  LocaleHeadContext,
  withFallbackHead,
} from '../../integration/default-head';
import { loadHome } from '../../integration/loaders';
import { localizeSlug } from '../../localize-slug';

export const Route = createFileRoute('/$locale/')({
  loader: async ({ context: { apolloClient, locale } }) => {
    const { apollo, missing, shell } = await loadHome({
      data: { slug: localizeSlug('', locale) },
    });

    mergeApolloCache(apolloClient, apollo);

    return { shell, missing };
  },
  head: withFallbackHead(({ match }: LocaleHeadContext<object>) =>
    pageJsonLd(match.context, {
      slug: localizeSlug('', match.context.locale),
    })
  ),
  component: Index,
});

function Index() {
  const locale = usePageLocale();

  return (
    <LinkContext.Provider value={{ prefetch: true }}>
      <ContentWidthProvider fullWidth>
        <PageContainer slug={localizeSlug('', locale)} />
      </ContentWidthProvider>
    </LinkContext.Provider>
  );
}
