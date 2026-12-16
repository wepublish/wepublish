import { useQuery } from '@apollo/client/react';
import { createFileRoute } from '@tanstack/react-router';
import { PageContainer } from '@wepublish/page/website';
import { usePageLocale } from '@wepublish/tenant/wepublish-site';
import { tagRoute, useReplaceSearch } from '@wepublish/utils/website/tanstack';
import {
  ArticleListDocument,
  TagDocument,
  TagType,
} from '@wepublish/website/api';
import { Tag } from '@wepublish/website/builder';
import { produce } from 'immer';
import { useMemo } from 'react';
import { z } from 'zod';

import { withNotFoundHead } from '../../../../integration/default-head';

const take = 25;

const pageSchema = z.object({
  page: z.coerce.number().gte(1).optional().default(1),
});

// The shared loader asks for what pages/a/tag/[tag].tsx did; the page shows only the articles of its language.
const route = tagRoute();

export const Route = createFileRoute('/$locale/a/tag/$tag')({
  ...route,
  head: withNotFoundHead(route.head),
  component: TagPage,
});

function TagPage() {
  const { tag } = Route.useParams();
  const { page } = pageSchema.parse(Route.useSearch());
  const locale = usePageLocale();
  const replaceSearch = useReplaceSearch();

  const variables = { take, skip: (page - 1) * take };

  const tagData = useQuery(TagDocument, {
    variables: {
      tag,
      type: TagType.Article,
    },
  });

  const pageId = tagData.data?.tag?.pageId;

  const articles = useQuery(ArticleListDocument, {
    skip: !tagData.data?.tag?.id || !!pageId,
    variables: {
      ...variables,
      filter: {
        tags: tagData.data?.tag ? [tagData.data.tag.id] : [],
      },
    },
  });

  const localizedArticles = useMemo(
    () => ({
      data: produce(articles.data, draft => {
        if (draft?.articles) {
          draft.articles.nodes = draft.articles.nodes.filter(article =>
            article.slug?.endsWith(`-${locale}`)
          );
        }
      }),
      loading: articles.loading,
      error: articles.error,
    }),
    [articles.data, articles.loading, articles.error, locale]
  );

  // An editor chose a page to show instead of the tag's articles.
  if (pageId) {
    return <PageContainer id={pageId} />;
  }

  return (
    <Tag
      tag={tagData}
      articles={localizedArticles}
      variables={variables}
      onVariablesChange={variables => {
        replaceSearch(previous => ({
          ...previous,
          page: variables?.skip ? variables.skip / take + 1 : 1,
        }));
      }}
    />
  );
}
