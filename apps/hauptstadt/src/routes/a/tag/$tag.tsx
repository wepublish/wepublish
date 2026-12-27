import { useQuery } from '@apollo/client/react';
import { css } from '@emotion/react';
import styled from '@emotion/styled';
import { createFileRoute } from '@tanstack/react-router';
import { TagTitleWrapper } from '@wepublish/tag/website';
import {
  bailOutNotFound,
  FourOhFourPage,
  mergeApolloCache,
  pageSearchSchema,
  tagJsonLd,
  useReplaceSearch,
} from '@wepublish/utils/website/tanstack';
import {
  ArticleListDocument,
  TagDocument,
  TagType,
} from '@wepublish/website/api';
import { Tag } from '@wepublish/website/builder';

import { notFoundHead } from '../../../integration/default-head';
import { loadTag, TAG_PAGE_TAKE as take } from '../../../integration/load-tag';

// Defined before the route: the route options read it at module load.
const StyledHauptstadtTagPage = styled(HauptstadtTagPage)`
  ${TagTitleWrapper} {
    grid-column: -1/1;
    grid-template-columns: minmax(0, 680px);
    justify-content: center;
    margin-top: ${({ theme }) => theme.spacing(2)};
  }

  ${TagTitleWrapper} p {
    ${({ theme }) => css(theme.typography.subtitle1)}
  }
`;

export const Route = createFileRoute('/a/tag/$tag')({
  validateSearch: pageSearchSchema,
  loader: async ({ context, params: { tag } }) => {
    const { apollo, articleFilter } = await loadTag({ data: { tag } });

    mergeApolloCache(context.apolloClient, apollo);

    if (!articleFilter) {
      return bailOutNotFound(context);
    }

    return { articleFilter };
  },
  head: ({ match, params }) => ({
    ...tagJsonLd(match.context, params),
    ...notFoundHead({ match }),
  }),
  component: StyledHauptstadtTagPage,
  notFoundComponent: FourOhFourPage,
});

function HauptstadtTagPage({ className }: { className?: string }) {
  const { tag } = Route.useParams();
  const { articleFilter } = Route.useLoaderData();
  const { page = 1 } = Route.useSearch();
  const replaceSearch = useReplaceSearch();

  const variables = { take, skip: (page - 1) * take };

  const tagData = useQuery(TagDocument, {
    variables: {
      tag,
      type: TagType.Article,
    },
  });

  const articles = useQuery(ArticleListDocument, {
    variables: {
      ...variables,
      filter: articleFilter,
    },
  });

  return (
    <Tag
      className={className}
      tag={tagData}
      articles={articles}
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
