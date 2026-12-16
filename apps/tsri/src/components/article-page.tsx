import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import {
  ArticleContainer as ArticleContainerDefault,
  ArticleListContainer,
  ArticleListWrapper,
  ArticleWrapper as DefaultArticleWrapper,
} from '@wepublish/article/website';
import { CommentListContainer } from '@wepublish/comments/website';
import { ContentWrapper } from '@wepublish/content/website';
import { TsriAdHeader, TsriAttentionCatcher } from '@wepublish/tenant/tsri';
import { H2 } from '@wepublish/ui';
import { useQueryParams } from '@wepublish/utils/website/tanstack';
import { ArticleDocument, CommentItemType } from '@wepublish/website/api';
import { useWebsiteBuilder } from '@wepublish/website/builder';

export const RELATED_TAKE = 7;

const AfterArticleWrapper = styled(DefaultArticleWrapper)`
  background-color: transparent !important;
`;

const AfterArticleTitle = styled(H2)`
  background-color: ${({ theme }) => theme.palette.common.black};
  color: ${({ theme }) => theme.palette.common.white};
  border-top-left-radius: 0.8rem;
  border-top-right-radius: 0.8rem;
  padding: 0.33rem 1rem;
  font-size: 1rem !important;
  line-height: 1.5rem !important;
  grid-column: -1 / 1;
  scroll-margin-top: ${({ theme }) => theme.spacing(8)};

  &:has(+ ${ArticleListWrapper}) {
    margin-bottom: ${({ theme }) => theme.spacing(-5)};
  }

  ${({ theme }) => theme.breakpoints.up('md')} {
    scroll-margin-top: ${({ theme }) => theme.spacing(5)};
  }
`;

export const AfterArticleAuthorWrapper = styled(ContentWrapper)`
  display: grid;
  grid-template-columns: min-content auto;

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: min-content 1fr min-content;
    max-width: unset;
  }
`;

const ArticleContainer = styled(ArticleContainerDefault)`
  ${TsriAttentionCatcher} {
    .MuiButton-root {
      padding-right: 2cqw;
    }
  }
`;

export function TsriArticlePage() {
  const { slug, id } = useQueryParams() as { slug?: string; id?: string };

  const { data } = useQuery(ArticleDocument, {
    fetchPolicy: 'cache-only',
    variables: { slug, id },
  });

  const { ArticleAuthor } = useWebsiteBuilder();

  return (
    <>
      <TsriAdHeader
        authors={data?.article?.latest.authors.map(({ author }) => author)}
      />

      <ArticleContainer
        slug={slug as never}
        id={id as never}
      >
        {!data?.article?.latest.hideAuthor &&
          data?.article?.latest.authors.map(({ author }) => (
            <AfterArticleAuthorWrapper
              key={author.id}
              fullWidth
            >
              <ArticleAuthor author={author} />
            </AfterArticleAuthorWrapper>
          ))}

        {data?.article && !data.article.disableComments && (
          <AfterArticleWrapper>
            <AfterArticleTitle
              component={'h2'}
              id="comments"
            >
              Kommentare
            </AfterArticleTitle>

            <CommentListContainer
              id={data.article.id}
              type={CommentItemType.Article}
              signUpUrl="/mitmachen"
            />
          </AfterArticleWrapper>
        )}
      </ArticleContainer>

      {data?.article && (
        <AfterArticleWrapper>
          <AfterArticleTitle component={'h2'}>
            Das könnte dich auch interessieren
          </AfterArticleTitle>

          <ArticleListContainer
            variables={{
              filter: { tags: data.article.tags.map(tag => tag.id) },
              take: RELATED_TAKE,
            }}
            filter={articles =>
              articles
                .filter(article => article.id !== data.article?.id)
                .splice(0, 6)
            }
          />
        </AfterArticleWrapper>
      )}
    </>
  );
}
