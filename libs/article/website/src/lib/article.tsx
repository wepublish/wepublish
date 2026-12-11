import styled from '@emotion/styled';
import {
  BuilderArticleProps,
  PeerInformation,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { ArticleListWrapper } from './article-list/article-list';
import { CommentListWrapper } from '@wepublish/comments/website';
import {
  ContentWrapper,
  PreviewStatusBanner,
  ContentUnavailable,
} from '@wepublish/content/website';
import { ArticleTrackingPixels } from './article-tracking-pixels';
import { Paywall } from '@wepublish/website/builder';
import { css, SerializedStyles } from '@emotion/react';

export const ArticleInfoWrapper = styled('aside')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(4)};
  grid-row-start: 2;
`;

export const defaultFadeoutStyles = css`
  max-height: 250px;
  overflow-x: hidden;
  overflow-y: hidden;
  mask-image: linear-gradient(
    to bottom,
    rgba(0, 0, 0, 1) 30%,
    rgba(0, 0, 0, 0) 100%
  );
`;

export const ArticleWrapper = styled(ContentWrapper)<{
  hideContent?: boolean;
  hideContentAfter?: number;
  fadeout?: boolean;
  fadeoutStyles?: SerializedStyles;
}>`
  ${({
    hideContent,
    fadeoutStyles = defaultFadeoutStyles,
    hideContentAfter = 3,
    fadeout,
  }) =>
    hideContent &&
    css`
      // Shows the first N blocks (usually title, image, richtext) and hides the
      // rest. Scripts and styles do not count: on TanStack a block can render
      // a <script> beside itself (Bildwurf), and emotion's <style> tags land
      // in here unless the tenant extracts them into <head>.
      > :nth-child(n + ${hideContentAfter + 1} of :not(script, style)):not(
          :is(${ArticleInfoWrapper})
        ) {
        display: none;
      }

      ${
        fadeout &&
        css`
          // fade out the third block (usually richtext) to indicate the user that a paywall is hitting.
          > :nth-child(${hideContentAfter} of :not(script, style)) {
            ${fadeoutStyles}
          }
        `
      }
    `}

  ${({ theme }) => theme.breakpoints.up('md')} {
    & > :is(${ArticleListWrapper}, ${CommentListWrapper}) {
      grid-column: 2/12;
    }
  }
`;

export function Article({
  className,
  data,
  children,
  showPaywall,
  hideContent,
  loading,
  error,
}: BuilderArticleProps) {
  const {
    ArticleSEO,
    ArticleAuthors,
    ArticleMeta,
    blocks: { Blocks },
  } = useWebsiteBuilder();

  const article = data?.article;

  return (
    <>
      {/* Outside the wrapper: on TanStack its JSON-LD <script> stays in the
          body and would count as a block for the paywall. */}
      {article && <ArticleSEO article={article} />}

      <ArticleWrapper
        className={className}
        hideContent={hideContent}
        hideContentAfter={article?.paywall?.hideContentAfter}
        fadeout={article?.paywall?.fadeout}
      >
        {!article && !loading && <ContentUnavailable />}
        {article && <PreviewStatusBanner />}

        {article && (
          <Blocks
            key={article.id}
            blocks={article.latest.blocks ?? []}
            type="Article"
          />
        )}

        <ArticleInfoWrapper>
          {article && <ArticleAuthors article={article} />}
          {article && <ArticleMeta article={article} />}

          {data?.article?.peer && (
            <PeerInformation
              {...data.article.peer}
              originUrl={data.article.latest.canonicalUrl ?? undefined}
            />
          )}
        </ArticleInfoWrapper>

        {showPaywall && article?.paywall && (
          <Paywall
            {...article.paywall}
            hideContent={hideContent}
          />
        )}

        {children}

        <ArticleTrackingPixels trackingPixels={article?.trackingPixels} />
      </ArticleWrapper>
    </>
  );
}
