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
} from '../../../integration/default-head';
import { localizeSlug } from '../../../localize-slug';

// pages/id/[id].tsx re-exported [slug].tsx: it asks for the id and the slug of the home page (`-de`).
export const Route = createFileRoute('/$locale/id/$id')({
  loader: async ({ context, params: { id } }) => {
    const { apollo, notFound, missing, shell } = await loadPage({
      data: { slug: localizeSlug(undefined, context.locale), id },
    });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }

    return { shell, missing };
  },
  head: withFallbackHead(
    ({ match, params: { id } }: LocaleHeadContext<{ id: string }>) =>
      pageJsonLd(match.context, {
        slug: localizeSlug(undefined, match.context.locale),
        id,
      })
  ),
  component: PageById,
  notFoundComponent: FourOhFourPage,
});

function PageById() {
  const { id } = Route.useParams();
  const locale = usePageLocale();

  return (
    <PageContainer
      slug={localizeSlug(undefined, locale) as never}
      id={id as never}
    />
  );
}
