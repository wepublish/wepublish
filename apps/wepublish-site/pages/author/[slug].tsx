import { CombinedGraphQLErrors } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import {
  authorArticlesPerPage,
  WepAuthorPage,
} from '@wepublish/tenant/wepublish-site';
import { getApiUrl } from '@wepublish/utils/website';
import {
  addClientCacheToProps,
  AuthorDocument,
  AuthorQuery,
  getApiClient,
  NavigationListDocument,
  PeerProfileDocument,
} from '@wepublish/website/api';
import { GetStaticProps } from 'next';
import { useRouter } from 'next/router';
import { z } from 'zod';

import {
  prefetchLanguageArticles,
  useLanguageArticles,
} from '../../src/language-articles';
import { usePageParam } from '../../src/use-page-param';

const slugSchema = z.object({
  slug: z.string(),
});

export default function AuthorPage() {
  const { query } = useRouter();
  const { slug } = slugSchema.parse(query);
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

export const getStaticPaths = async () => ({
  paths: [],
  fallback: 'blocking',
});

export const getStaticProps: GetStaticProps = async ({ params, locale }) => {
  const slug = params?.slug?.toString();
  const client = getApiClient(getApiUrl(), []);

  const [author] = await Promise.all([
    client.query<AuthorQuery>({
      query: AuthorDocument,
      variables: {
        slug,
      },
    }),
    client.query({
      query: NavigationListDocument,
    }),
    client.query({
      query: PeerProfileDocument,
    }),
  ]);

  const is404 =
    CombinedGraphQLErrors.is(author.error) &&
    author.error.errors.find(({ extensions }) => extensions?.status === 404);

  if (is404) {
    return {
      notFound: true,
      revalidate: 1,
    };
  }

  if (author.data?.author?.id) {
    await prefetchLanguageArticles(client, {
      locale,
      perPage: authorArticlesPerPage,
      authorId: author.data.author.id,
    });
  }

  const props = addClientCacheToProps(client, {});

  return {
    props,
    revalidate: 60,
  };
};
