import { useQuery } from '@apollo/client/react';
import {
  ArticleContainer,
  ArticleListContainer,
} from '@wepublish/article/website';
import {
  isTeaserGridBlock,
  isTeaserGridFlexBlock,
  isTeaserListBlock,
  isTeaserSlotsBlock,
} from '@wepublish/block-content/website';
import { CommentListContainer } from '@wepublish/comments/website';
import { ShowPaywallContext, useShowPaywall } from '@wepublish/paywall/website';
import {
  ArticleWrapperAppendix,
  ArticleWrapperComments,
  DuplicatedPaywall,
} from '@wepublish/tenant/hauptstadt';
import {
  useQueryParams,
  useReplaceSearch,
} from '@wepublish/utils/website/tanstack';
import { ArticleDocument, CommentItemType } from '@wepublish/website/api';
import { Link, useWebsiteBuilder } from '@wepublish/website/builder';
import { anyPass } from 'ramda';
import { ComponentProps, useEffect } from 'react';

export type StandaloneArticlePageProps = {
  slug?: string;
  id?: string;
};

export function StandaloneArticlePage({
  slug,
  id,
}: StandaloneArticlePageProps) {
  const { articleId } = useQueryParams();
  const replaceSearch = useReplaceSearch();
  const {
    elements: { H4 },
  } = useWebsiteBuilder();

  const { data } = useQuery(ArticleDocument, {
    fetchPolicy: 'cache-only',
    variables: {
      slug,
      id,
    },
  });

  const lastBlock = data?.article.latest.blocks.at(-1);
  const isLastBlockTeaser =
    lastBlock &&
    anyPass([
      isTeaserGridBlock,
      isTeaserSlotsBlock,
      isTeaserGridFlexBlock,
      isTeaserListBlock,
    ])(lastBlock);

  const { showPaywall } = useShowPaywall(data?.article.paywall);
  const showDuplicatedPaywall = (data?.article.latest.blocks.length ?? 0) > 4;
  const dropArticleId = !showPaywall && !!articleId;

  // Next replaced the address during render; a router navigation belongs in an effect.
  useEffect(() => {
    if (dropArticleId) {
      replaceSearch(({ articleId: _articleId, ...search }) => search);
    }
  }, [dropArticleId, replaceSearch]);

  const containerProps = {
    slug,
    id,
  } as ComponentProps<typeof ArticleContainer>;

  return (
    <>
      <ShowPaywallContext.Provider
        value={{
          hideContent: articleId === data?.article.id ? undefined : false,
        }}
      >
        <ArticleContainer {...containerProps}>
          {showDuplicatedPaywall && (
            <DuplicatedPaywall paywall={data?.article?.paywall} />
          )}
        </ArticleContainer>
      </ShowPaywallContext.Provider>

      {data?.article && !isLastBlockTeaser && (
        <ArticleWrapperAppendix>
          <H4 component={'h2'}>Das könnte dich auch interessieren</H4>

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
        </ArticleWrapperAppendix>
      )}

      {data?.article && !data.article.disableComments && (
        <ArticleWrapperComments>
          <div>
            <H4
              component={'h2'}
              id="comments"
            >
              Diskussion
            </H4>

            <small>
              <Link
                href="/unsere-etikette"
                target="_blank"
              >
                Unsere Etikette
              </Link>
            </small>
          </div>

          <CommentListContainer
            id={data.article.id}
            type={CommentItemType.Article}
          />
        </ArticleWrapperComments>
      )}
    </>
  );
}
