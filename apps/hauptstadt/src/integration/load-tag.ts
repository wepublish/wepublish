import { ApolloClient } from '@apollo/client';
import { createServerFn } from '@tanstack/react-start';
import {
  prefetchPageForTag,
  revalidateFor,
  type WebsiteShell,
} from '@wepublish/utils/website';
import { runContentQueries } from '@wepublish/utils/website/tanstack/server';
import {
  ArticleListDocument,
  TagDocument,
  TagListDocument,
  TagType,
} from '@wepublish/website/api';

import {
  TagArticleFilter,
  tagArticleFilter,
  tagPageRule,
  tagPageRuleTags,
} from '../archiviert';

export const TAG_PAGE_TAKE = 25;

// null is getStaticProps' notFound; a failing api throws (revalidateFor), so the page cache keeps the last good page.
export const prefetchTagPage = async (
  client: ApolloClient,
  tag: string
): Promise<{
  articleFilter: TagArticleFilter;
  pageForTag: Awaited<ReturnType<typeof prefetchPageForTag>>;
} | null> => {
  const tagResult = await client.query({
    query: TagDocument,
    variables: { tag, type: TagType.Article },
  });

  const pageTag = tagResult.data?.tag;

  if (tagResult.error || !pageTag) {
    revalidateFor(pageTag, tagResult.error);

    return null;
  }

  const rule = tagPageRule(pageTag.tag);

  if (rule.hidden) {
    return null;
  }

  const ruleTagNames = tagPageRuleTags(rule);
  const ruleTagIds: Record<string, string> = {};

  if (ruleTagNames.length) {
    const ruleTags = await client.query({
      query: TagListDocument,
      variables: {
        filter: { tags: ruleTagNames, type: TagType.Article },
      },
    });

    for (const node of ruleTags.data?.tags?.nodes ?? []) {
      if (node.tag) {
        ruleTagIds[node.tag.toLowerCase()] = node.id;
      }
    }
  }

  const articleFilter = tagArticleFilter(pageTag.id, rule, ruleTagIds);

  // An editor chose a page to show instead of the tag's articles.
  const pageForTag = await prefetchPageForTag(client, pageTag);

  if (!pageForTag) {
    await client.query({
      query: ArticleListDocument,
      variables: { take: TAG_PAGE_TAKE, skip: 0, filter: articleFilter },
    });
  }

  return { articleFilter, pageForTag };
};

export const loadTag = createServerFn({ method: 'GET' })
  .validator((data: { tag: string }) => data)
  .handler(async ({ data: { tag } }) => {
    let articleFilter = null as TagArticleFilter | null;
    let shell: WebsiteShell | undefined;

    const apollo = await runContentQueries(async client => {
      const result = await prefetchTagPage(client, tag);

      if (!result) {
        return null;
      }

      articleFilter = result.articleFilter;
      shell = result.pageForTag?.shell;

      return result.pageForTag?.page;
    });

    return { apollo, articleFilter, shell };
  });
