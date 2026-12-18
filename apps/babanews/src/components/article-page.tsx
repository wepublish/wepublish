import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { capitalize, Chip } from '@mui/material';
import { useNavigate } from '@tanstack/react-router';
import {
  ArticleContainer,
  ArticleListContainer,
  ArticleWrapper,
} from '@wepublish/article/website';
import { CommentListContainer } from '@wepublish/comments/website';
import { useQueryParams } from '@wepublish/utils/website/tanstack';
import { ArticleDocument, CommentItemType } from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';

export const ArticleTagList = styled('div')`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(75px, max-content));
  gap: ${({ theme }) => theme.spacing(1)};
`;

export function BabanewsArticlePage() {
  const { slug, id } = useQueryParams() as { slug?: string; id?: string };
  const navigate = useNavigate();
  const {
    elements: { H3 },
  } = useWebsiteBuilder();

  const { data } = useQuery(ArticleDocument, {
    fetchPolicy: 'cache-only',
    variables: { slug, id },
  });

  return (
    <>
      <ArticleContainer
        slug={slug as never}
        id={id as never}
      >
        <ArticleTagList>
          {data?.article?.tags.map((tag, index) => (
            <Chip
              key={index}
              label={capitalize(tag.tag ?? '')}
              variant="outlined"
              onClick={() => navigate({ href: tag.url })}
            />
          ))}
        </ArticleTagList>
      </ArticleContainer>

      {data?.article && (
        <>
          <ArticleWrapper>
            <H3 component={'h2'}>Das könnte dich auch interessieren</H3>
            <ArticleListContainer
              variables={{
                filter: { tags: data.article.tags.map(tag => tag.id) },
                take: 4,
              }}
              filter={articles =>
                articles
                  .filter(article => article.id !== data.article?.id)
                  .splice(0, 3)
              }
            />
          </ArticleWrapper>

          {!data.article.disableComments && (
            <ArticleWrapper>
              <H3 component={'h2'}>Kommentare</H3>
              <CommentListContainer
                id={data.article.id}
                type={CommentItemType.Article}
              />
            </ArticleWrapper>
          )}
        </>
      )}
    </>
  );
}
