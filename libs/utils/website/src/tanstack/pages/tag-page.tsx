import { ApolloClient } from '@apollo/client';
import { createServerFn } from '@tanstack/react-start';
import { TagContainer } from '@wepublish/tag/website';
import {
  ArticleListDocument,
  TagDocument,
  TagType,
} from '@wepublish/website/api';
import { z } from 'zod';

import { revalidateFor } from '../../lib/revalidate-for';
import { useQueryParams, useReplaceSearch } from '../router-hooks';
import { runContentQueries } from '../ssr';

export const DEFAULT_TAG_TAKE = 25;

const pageSchema = z.object({
  page: z.coerce.number().gte(1).optional().default(1),
  tag: z.string(),
});

/** Server-side half of the tag loader. See `runContentQueries`. */
export const loadTag = createServerFn({ method: 'GET' })
  .validator((data: { tag: string; page?: number; take?: number }) => data)
  .handler(async ({ data }) => {
    let found = false;

    const apollo = await runContentQueries(async client => {
      const tag = await prefetchTag(client, data);

      found = !!tag;

      return tag;
    });

    return { apollo, found };
  });

/**
 * TanStack port of `TagPageGetStaticProps`. Returns `null` when the tag does
 * not exist so the route can answer with a 404 — Next returned
 * `{ notFound: true, revalidate: 1 }` here. A failing api throws instead
 * (`revalidateFor`), so the page cache keeps the last good page.
 */
export const prefetchTag = async (
  client: ApolloClient,
  {
    tag,
    page = 1,
    take = DEFAULT_TAG_TAKE,
  }: { tag: string; page?: number; take?: number }
) => {
  const tagResult = await client.query({
    query: TagDocument,
    variables: { tag, type: TagType.Article },
  });

  if (tagResult.error || !tagResult.data?.tag) {
    revalidateFor(tagResult.data?.tag, tagResult.error);

    return null;
  }

  await client.query({
    query: ArticleListDocument,
    variables: {
      take,
      skip: (page - 1) * take,
      filter: { tags: [tagResult.data.tag.id] },
    },
  });

  return tagResult.data.tag;
};

/** TanStack port of `TagPage`. */
export function TagPage({
  className,
  take = DEFAULT_TAG_TAKE,
}: {
  className?: string;
  take?: number;
}) {
  const replaceSearch = useReplaceSearch();
  const { page, tag } = pageSchema.parse(useQueryParams());

  return (
    <TagContainer
      className={className}
      tag={tag}
      type={TagType.Article}
      variables={{ take, skip: (page - 1) * take }}
      onVariablesChange={variables => {
        replaceSearch(previous => ({
          ...previous,
          page: variables?.skip ? variables.skip / take + 1 : 1,
        }));
      }}
    />
  );
}
