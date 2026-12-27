import { createFileRoute } from '@tanstack/react-router';
import { ArticleContainer } from '@wepublish/article/website';
import { usePageLocale } from '@wepublish/tenant/wepublish-site';
import {
  articleJsonLd,
  bailOutNotFound,
  FourOhFourPage,
  mergeApolloCache,
} from '@wepublish/utils/website/tanstack';

import {
  LocaleHeadContext,
  withFallbackHead,
} from '../../../integration/default-head';
import { loadArticle } from '../../../integration/loaders';
import { localizeSlug } from '../../../localize-slug';

export const Route = createFileRoute('/$locale/a/$slug')({
  loader: async ({ context, params: { slug } }) => {
    const { apollo, notFound, missing } = await loadArticle({
      data: { slug: localizeSlug(slug, context.locale) },
    });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }

    return { missing };
  },
  head: withFallbackHead(
    ({ match, params: { slug } }: LocaleHeadContext<{ slug: string }>) =>
      articleJsonLd(match.context, {
        slug: localizeSlug(slug, match.context.locale),
      })
  ),
  component: ArticleBySlug,
  notFoundComponent: FourOhFourPage,
});

function ArticleBySlug() {
  const { slug } = Route.useParams();
  const locale = usePageLocale();

  return <ArticleContainer slug={localizeSlug(slug, locale)} />;
}
