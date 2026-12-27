import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  ArticleContainer,
  ArticleListContainer,
} from '@wepublish/article/website';
import { CommentListContainer } from '@wepublish/comments/website';
import { useQueryParams } from '@wepublish/utils/website/tanstack';
import {
  ArticleDocument,
  CommentItemType,
  FullTagFragment,
  TagListDocument,
} from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';

import {
  EXCLUDED_TAGS_VARIABLES,
  RECENT_ARTICLES_SHOWN,
  recentArticlesVariables,
} from '../integration/load-article';

export const ArticleWrapper = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(3)};
  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-column: 1/12;
  }
`;

export function OnlineReportsArticlePage() {
  const { slug, id } = useQueryParams() as { slug?: string; id?: string };
  const {
    elements: { H2 },
  } = useWebsiteBuilder();

  const { data } = useQuery(ArticleDocument, {
    fetchPolicy: 'cache-only',
    variables: { slug, id },
  });

  const tags = useQuery(TagListDocument, {
    fetchPolicy: 'cache-only',
    variables: EXCLUDED_TAGS_VARIABLES,
  });

  return (
    <>
      <ArticleContainer
        slug={slug as never}
        id={id as never}
      />

      {data?.article && tags.data && (
        <ArticleWrapper>
          <H2 component={'h2'}>Aktuelle Beiträge</H2>

          <ArticleListContainer
            variables={recentArticlesVariables(
              tags.data.tags.nodes.map((tag: FullTagFragment) => tag.id)
            )}
            filter={articles =>
              articles
                .filter(article => article.id !== data.article.id)
                .splice(0, RECENT_ARTICLES_SHOWN)
            }
          />
          <div id={'comments'} />
        </ArticleWrapper>
      )}

      {data?.article && !data.article.disableComments && (
        <ArticleWrapper>
          <H2 component={'h2'}>Kommentare</H2>
          <CommentListContainer
            id={data.article.id}
            type={CommentItemType.Article}
          />
        </ArticleWrapper>
      )}
    </>
  );
}
