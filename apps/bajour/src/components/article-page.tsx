import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { css } from '@mui/material';
import {
  Article,
  ArticleContainer,
  ArticleList,
  ArticleListContainer,
  ArticleWrapper,
} from '@wepublish/article/website';
import { ArticleAuthor } from '@wepublish/author/website';
import { PollBlock } from '@wepublish/block-content/website';
import { Comment } from '@wepublish/comments/website';
import { ContentWrapper } from '@wepublish/content/website';
import {
  BajourComment,
  BajourContainer as Container,
  BajourTeaserSlider,
  BriefingNewsletter,
  CommentListContainer,
  FdTArticle,
  FdtPollBlock,
  SEARCH_SLIDER_TAG,
  SearchSlider,
} from '@wepublish/tenant/bajour';
import { useQueryParams } from '@wepublish/utils/website/tanstack';
import {
  ArticleDocument,
  CommentItemType,
  CommentSort,
  SortOrder,
} from '@wepublish/website/api';
import {
  BuilderArticleListProps,
  useWebsiteBuilder,
  WebsiteBuilderProvider,
} from '@wepublish/website/builder';
import { ComponentProps } from 'react';

export const RELATED_TAKE = 4;

const uppercase = css`
  text-transform: uppercase;
`;

const RelatedArticleSlider = (props: BuilderArticleListProps) => {
  return (
    <WebsiteBuilderProvider blocks={{ TeaserGrid: BajourTeaserSlider }}>
      <ArticleList {...props} />
    </WebsiteBuilderProvider>
  );
};

export const AuthorWrapper = styled(ContentWrapper)`
  margin: 0 ${({ theme }) => theme.spacing(6)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    margin: 0;
  }
`;

export function BajourArticlePage() {
  const { slug, id } = useQueryParams() as { slug?: string; id?: string };
  const {
    elements: { H5 },
  } = useWebsiteBuilder();

  const { data } = useQuery(ArticleDocument, {
    fetchPolicy: 'cache-only',
    variables: {
      slug: slug as string,
      id: id as string,
    },
  });

  const containerProps = {
    slug,
    id,
  } as ComponentProps<typeof ArticleContainer>;

  const isFDT = data?.article?.tags.some(
    ({ tag }) => tag === 'frage-des-tages'
  );
  const isSearchSlider = data?.article?.tags.some(
    ({ tag }) => tag === SEARCH_SLIDER_TAG
  );

  return (
    <WebsiteBuilderProvider
      ArticleList={RelatedArticleSlider}
      blocks={{
        Poll: isFDT ? FdtPollBlock : PollBlock,
      }}
      Article={isFDT ? FdTArticle : Article}
      Comment={isFDT ? BajourComment : Comment}
    >
      <Container>
        {isSearchSlider && data?.article ?
          <SearchSlider
            key={data.article.id}
            article={data.article}
            includeSEO
          />
        : <>
            <ArticleContainer {...containerProps} />
            <BriefingNewsletter />

            {data?.article && !isSearchSlider && (
              <>
                <ArticleWrapper>
                  <H5
                    component={'h2'}
                    css={uppercase}
                  >
                    Das könnte dich auch interessieren
                  </H5>

                  <ArticleListContainer
                    variables={{
                      filter: { tags: data.article.tags.map(tag => tag.id) },
                      take: RELATED_TAKE,
                    }}
                    filter={articles =>
                      articles
                        .filter(article => article.id !== data.article?.id)
                        .splice(0, 3)
                    }
                  />
                </ArticleWrapper>

                {!isFDT &&
                  data.article.latest.authors.map(({ author }) => (
                    <AuthorWrapper key={author.id}>
                      <ArticleAuthor author={author} />
                    </AuthorWrapper>
                  ))}

                {!isFDT && (
                  <ArticleWrapper>
                    <H5
                      component={'h2'}
                      css={uppercase}
                    >
                      Kommentare
                    </H5>

                    {!data.article.disableComments && (
                      <CommentListContainer
                        id={data.article.id}
                        type={CommentItemType.Article}
                        variables={{
                          sort: CommentSort.Rating,
                          order: SortOrder.Descending,
                        }}
                        maxCommentDepth={1}
                      />
                    )}
                  </ArticleWrapper>
                )}
              </>
            )}
          </>
        }
      </Container>
    </WebsiteBuilderProvider>
  );
}
