import { css, SerializedStyles } from '@emotion/react';
import styled from '@emotion/styled';
import { ArticleTrackingPixels } from '@wepublish/article/website';
import {
  ContentUnavailable,
  ContentWidthProvider,
  ContentWrapper,
} from '@wepublish/content/website';
import { FullBlockFragment } from '@wepublish/website/api';
import {
  BuilderArticleProps,
  PeerInformation,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { Paywall } from '@wepublish/website/builder';

import { ArticleInfo } from './article-info';
import { contentMaxWidth } from './page-columns';
import { blockGap } from './wep-content-wrapper';
import { fullWidthMain } from './wep-page';

export const ArticleInfoWrapper = styled('aside')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(4)};
  // Right below the intro (title block)
  grid-row-start: 2;
  // 40px below the lead of the intro, closer than the gap between blocks
  margin-top: calc(${({ theme }) => theme.spacing(5)} - ${blockGap});
  align-self: start;

  ${({ theme }) => theme.breakpoints.up('md')} {
    width: calc(100% * ${({ theme }) => theme.layout.columns.intro});
    justify-self: start;
  }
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
  padding-bottom: ${({ theme }) => theme.spacing(14)};
  // The page margin of the container of <main> (its gutters), which the
  // article takes over to place its blocks
  padding-inline: ${({ theme }) => theme.spacing(2)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    padding-inline: ${({ theme }) => theme.spacing(3)};
  }

  // The hero columns in the middle, each block in its column (see BlockColumn)
  ${({ theme }) => theme.breakpoints.up('md')} {
    padding-inline: max(
      ${({ theme }) => theme.spacing(3)},
      (100% - ${({ theme }) => contentMaxWidth(theme)}) / 2
    );
  }

  ${({
    hideContent,
    fadeoutStyles = defaultFadeoutStyles,
    hideContentAfter = 3,
    fadeout,
  }) =>
    hideContent &&
    css`
      // Exception to the rule of no structural selectors: the paywall shows
      // the first N blocks (usually title, image, richtext) and hides the rest.
      // Scripts and styles do not count (fullWidthMain, a Bildwurf block).
      > :nth-child(n + ${hideContentAfter + 1} of :not(script, style)):not(
          ${ArticleInfoWrapper}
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
`;

export function WepArticle({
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
    blocks: { Blocks },
  } = useWebsiteBuilder();

  const article = data?.article;

  return (
    <ContentWidthProvider fullWidth>
      <ArticleWrapper
        className={className}
        hideContent={hideContent}
        hideContentAfter={article?.paywall?.hideContentAfter}
        fadeout={article?.paywall?.fadeout}
      >
        {fullWidthMain}

        {!article && !loading && <ContentUnavailable />}

        {article && <ArticleSEO article={article} />}

        {article && (
          <Blocks
            key={article.id}
            blocks={(article.latest.blocks as FullBlockFragment[]) ?? []}
            type="Article"
          />
        )}

        <ArticleInfoWrapper>
          {article && <ArticleInfo article={article} />}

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
    </ContentWidthProvider>
  );
}
