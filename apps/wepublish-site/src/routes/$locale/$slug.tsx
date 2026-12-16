import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import { usePageLocale } from '@wepublish/tenant/wepublish-site';
import {
  bailOutNotFound,
  FourOhFourPage,
  loadPage,
  mergeApolloCache,
  pageJsonLd,
} from '@wepublish/utils/website/tanstack';

import {
  LocaleHeadContext,
  withFallbackHead,
} from '../../integration/default-head';
import { localizeSlug } from '../../localize-slug';

export const Route = createFileRoute('/$locale/$slug')({
  loader: async ({ context, params: { slug } }) => {
    const { apollo, notFound, missing, shell } = await loadPage({
      data: { slug: localizeSlug(slug, context.locale) },
    });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }

    return { shell, missing };
  },
  head: withFallbackHead(
    ({ match, params: { slug } }: LocaleHeadContext<{ slug: string }>) =>
      pageJsonLd(match.context, {
        slug: localizeSlug(slug, match.context.locale),
      })
  ),
  component: PageBySlug,
  notFoundComponent: FourOhFourPage,
});

function PageBySlug() {
  const { slug } = Route.useParams();
  const locale = usePageLocale();

  return <PageContainer slug={localizeSlug(slug, locale)} />;
}
