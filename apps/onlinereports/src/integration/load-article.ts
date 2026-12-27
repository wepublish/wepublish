import { createServerFn } from '@tanstack/react-start';
import { isNotFoundError } from '@wepublish/utils/website/tanstack';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  ArticleDocument,
  ArticleListDocument,
  ArticleSort,
  CommentListDocument,
  SortOrder,
  TagListDocument,
  TagType,
} from '@wepublish/website/api';

export const RECENT_ARTICLES_SHOWN = 4;

export const EXCLUDED_TAGS_VARIABLES = {
  filter: {
    tags: ['Gelesen & gedacht', 'RückSpiegel'],
    type: TagType.Article,
  },
};

export const recentArticlesVariables = (tagsNotIn: string[]) => ({
  sort: ArticleSort.PublishedAt,
  order: SortOrder.Descending,
  take: RECENT_ARTICLES_SHOWN + 1,
  filter: { tagsNotIn },
});

/** pages/a/[slug].tsx's getStaticProps: the article, then the recent articles outside the excluded tags and the comments. */
export const loadArticle = createServerFn({ method: 'GET' })
  .validator((data: { slug?: string; id?: string }) => data)
  .handler(async ({ data }) => {
    let notFound = false;

    const apollo = await runContentQueries(async client => {
      const article = await client.query({
        query: ArticleDocument,
        variables: data,
      });

      notFound = isNotFoundError(article.error);

      if (!notFound && article.data?.article) {
        const excludedTags = await client.query({
          query: TagListDocument,
          variables: EXCLUDED_TAGS_VARIABLES,
        });

        await Promise.all([
          client.query({
            query: ArticleListDocument,
            variables: recentArticlesVariables(
              excludedTags.data?.tags.nodes.map(tag => tag.id) ?? []
            ),
          }),
          client.query({
            query: CommentListDocument,
            variables: { itemId: article.data.article.id },
          }),
        ]);
      }

      return article;
    });

    return { apollo, notFound };
  });
