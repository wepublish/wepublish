import { ApolloClient } from '@apollo/client';
import { useQuery } from '@apollo/client/react';
import { languageOf } from '@wepublish/tenant/wepublish-site';
import {
  ArticleListDocument,
  TagDocument,
  TagType,
} from '@wepublish/website/api';
import { useRouter } from 'next/router';

/**
 * Every article has the tag of its language ("de", "fr" or "en"), so the API pages
 * the articles of one language itself. Without a language in the address the
 * site is German.
 */
export const languageTagVariables = (locale: string | undefined) => ({
  tag: languageOf(locale),
  type: TagType.Article,
});

type ArticlePage = {
  tagId: string;
  /** From 1 */
  page: number;
  perPage: number;
  /** Only the articles of this person */
  authorId?: string;
};

export const languageArticleVariables = ({
  tagId,
  page,
  perPage,
  authorId,
}: ArticlePage) => ({
  take: perPage,
  skip: (page - 1) * perPage,
  filter: {
    tags: [tagId],
    ...(authorId ? { authors: [authorId] } : {}),
  },
});

/**
 * One page of the articles in the language of the page and how many there
 * are. Before the language has its tag, there are none.
 */
export const useLanguageArticles = ({
  page,
  perPage,
  authorId,
  skip = false,
}: Omit<ArticlePage, 'tagId'> & { skip?: boolean }) => {
  const { locale } = useRouter();

  const tag = useQuery(TagDocument, {
    fetchPolicy: 'cache-first',
    variables: languageTagVariables(locale),
  });
  const tagId = tag.data?.tag?.id;

  const articles = useQuery(ArticleListDocument, {
    fetchPolicy: 'cache-first',
    skip: skip || !tagId,
    variables:
      tagId ?
        languageArticleVariables({ tagId, page, perPage, authorId })
      : undefined,
  });
  // Keeps the shown page while the next one loads
  const data = articles.data ?? articles.previousData;

  return {
    articles: data?.articles.nodes ?? [],
    articleCount: data?.articles.totalCount ?? 0,
  };
};

/**
 * Loads the tag of the language and the first page of its articles on the
 * server, so the page comes with them.
 */
export const prefetchLanguageArticles = async (
  client: Pick<ApolloClient, 'query'>,
  {
    locale,
    perPage,
    authorId,
  }: { locale: string | undefined; perPage: number; authorId?: string }
) => {
  const { data } = await client.query({
    query: TagDocument,
    variables: languageTagVariables(locale),
  });
  const tagId = data?.tag?.id;

  if (!tagId) {
    return;
  }

  await client.query({
    query: ArticleListDocument,
    variables: languageArticleVariables({ tagId, page: 1, perPage, authorId }),
  });
};
