import { useQuery } from '@apollo/client/react';
import { createFileRoute } from '@tanstack/react-router';
import {
  authorArticlesPerPage,
  WepAuthorPage,
} from '@wepublish/tenant/wepublish-site';
import {
  bailOutNotFound,
  FourOhFourPage,
  mergeApolloCache,
} from '@wepublish/utils/website/tanstack';
import { AuthorDocument } from '@wepublish/website/api';

import { defaultHead, notFoundHead } from '../../../integration/default-head';
import { loadAuthor } from '../../../integration/loaders';
import { useLanguageArticles } from '../../../language-articles';
import { pageFromSearch, usePageParam } from '../../../use-page-param';

export const Route = createFileRoute('/$locale/author/$slug')({
  loaderDeps: ({ search }) => ({ page: pageFromSearch(search) }),
  loader: async ({ context, params: { slug }, deps: { page } }) => {
    const { apollo, notFound } = await loadAuthor({
      data: { slug, locale: context.locale, page },
    });

    mergeApolloCache(context.apolloClient, apollo);

    if (notFound) {
      await bailOutNotFound(context);
    }
  },
  component: AuthorPage,
  notFoundComponent: FourOhFourPage,
  // A 404 keeps the CMS 404 page's PageSEO title, the one next/head kept over _app.tsx's.
  head: ctx =>
    ctx.match.status === 'notFound' ? notFoundHead(ctx) : defaultHead(),
});

function AuthorPage() {
  const { slug } = Route.useParams();
  const { page, setPage } = usePageParam();

  const { data } = useQuery(AuthorDocument, {
    fetchPolicy: 'cache-only',
    variables: { slug },
  });

  // The articles of the person in the language of the page, as the API pages them
  const { articles, articleCount } = useLanguageArticles({
    page,
    perPage: authorArticlesPerPage,
    authorId: data?.author?.id,
    skip: !data?.author?.id,
  });

  if (!data?.author) {
    return null;
  }

  return (
    <WepAuthorPage
      author={data.author}
      articles={articles}
      articleCount={articleCount}
      page={page}
      onPageChange={setPage}
    />
  );
}
