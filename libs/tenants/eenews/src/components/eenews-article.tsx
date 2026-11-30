import { useQuery } from '@apollo/client/react';
import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import { ArticleTrackingPixels } from '@wepublish/article/website';
import { Blocks, QuoteBlockWrapper } from '@wepublish/block-content/website';
import { CommentListContainer } from '@wepublish/comments/website';
import { ContentUnavailable } from '@wepublish/content/website';
import {
  ArticleListDocument,
  CommentItemType,
  FullBlockFragment,
  FullTeaserFragment,
} from '@wepublish/website/api';
import {
  BuilderArticleProps,
  Image,
  Link,
  Paywall,
  useTimeZone,
  useWebsiteBuilder,
  WebsiteBuilderProvider,
} from '@wepublish/website/builder';
import { MdChevronLeft } from 'react-icons/md';

import { ArticleAdsSuppressedContext } from './article-ads-context';
import { ArticlePropertiesContext } from './article-properties-context';
import { EenewsTeaser } from './teasers/eenews-teaser';

const PUBLIREPORTAGE_TAG = 'publireportage';

const Wrapper = styled('article')`
  max-width: 760px;
  margin: 0 auto;
  padding: 48px 24px 64px;
  ${({ theme }) => theme.breakpoints.down('sm')} {
    padding: 28px 20px 48px;
  }
`;

const BackLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: none;
  border: 0;
  padding: 0;
  margin: 0 0 40px;
  color: ${({ theme }) => theme.palette.primary.main};
  text-decoration: none;
  &:hover {
    text-decoration: underline;
  }
`;

const Eyebrow = styled('div')`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 16px;
  color: ${({ theme }) => theme.palette.primary.main};
`;

const MetaSep = styled('span')`
  font-weight: 400;
  margin: 0 4px;
  opacity: 0.7;
`;

const PreTitle = styled(Typography)`
  display: inline-block;
  margin: 0 0 12px;
  color: ${({ theme }) => theme.palette.common.white};
  padding: 0.3rem 0.4rem 0.2rem;
  background-color: ${({ theme }) => theme.palette.primary.main};
  ${({ theme }) => theme.breakpoints.up('md')} {
    font-size: 16px;
  }
`;

const TitleLine = styled(Typography)`
  display: block;
  margin: 0 0 28px;
  color: ${({ theme }) => theme.palette.primary.main};
  text-wrap: balance;
  ${({ theme }) => theme.breakpoints.up('md')} {
    font-size: clamp(38px, 4vw, 44px);
  }
`;

const LeadTop = styled(Typography)`
  display: block;
  margin: 0 0 20px;
  color: ${({ theme }) => theme.palette.primary.main};
`;

const Byline = styled('div')`
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  margin: 0 0 28px;
  padding-bottom: 18px;
  border-bottom: 1px solid ${({ theme }) => theme.palette.divider};
`;

const BylineItem = styled('span')`
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
`;

const BylineName = styled(Typography)`
  color: ${({ theme }) => theme.palette.primary.main};
`;

const BylineRole = styled(Typography)`
  color: ${({ theme }) => theme.palette.text.secondary};
`;

const HeroFigure = styled('figure')`
  margin: 0 0 28px;
`;

const HeroFrame = styled('div')`
  overflow: hidden;
  background: ${({ theme }) => theme.palette.background.skeleton};
`;

const HeroImage = styled(Image)`
  width: 100%;
  height: auto;
  max-height: unset;
  object-fit: cover;
`;

const HeroCaption = styled(Typography)`
  display: block;
  margin-top: 10px;
  color: ${({ theme }) => theme.palette.text.secondary};
`;

const HeroCredit = styled('span')`
  opacity: 0.8;
`;

const BreakingFlag = styled('div')`
  display: inline-flex;
  margin-bottom: 16px;
`;

const BreakingBadge = styled(Typography)`
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 14px;
  background: ${({ theme }) => theme.palette.live};
  color: ${({ theme }) => theme.palette.background.paper};
  border-radius: 3px;
`;

const Body = styled('div')`
  color: ${({ theme }) => theme.palette.text.primary};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing(3)};

  ${QuoteBlockWrapper} {
    margin-left: 0;
    color: ${({ theme }) => theme.palette.primary.main};
    border-color: ${({ theme }) => theme.palette.primary.main};

    p::before {
      content: '«';
    }
    p::after {
      content: '»';
    }
  }
`;

const ShareRow = styled('div')`
  margin-top: 48px;
  padding-top: 24px;
  border-top: 1px solid ${({ theme }) => theme.palette.divider};
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
`;

const ShareLabel = styled(Typography)`
  color: ${({ theme }) => theme.palette.primary.main};
`;

const CommentsSection = styled('section')`
  margin-top: 48px;
  padding-top: 24px;
  border-top: 1px solid ${({ theme }) => theme.palette.divider};
`;

const CommentsTitle = styled(Typography)`
  display: block;
  margin: 0 0 24px;
  color: ${({ theme }) => theme.palette.primary.main};
`;

const Related = styled('section')`
  max-width: var(--max-width);
  margin: 0 auto;
  padding: 48px 56px 80px;
  ${({ theme }) => theme.breakpoints.down('sm')} {
    padding: 32px 20px 56px;
  }
`;

const RelatedTitle = styled(Typography)`
  display: block;
  margin: 0 0 28px;
  text-align: center;
  color: ${({ theme }) => theme.palette.primary.main};
`;

const RelatedGrid = styled('div')`
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 36px 32px;
  ${({ theme }) => theme.breakpoints.down('md')} {
    grid-template-columns: repeat(2, 1fr);
    gap: 24px;
  }
  ${({ theme }) => theme.breakpoints.down('sm')} {
    grid-template-columns: 1fr;
    gap: 50px;
  }
`;

const formatDateDE = (
  raw: string | Date | null | undefined,
  timeZone: string
): string => {
  if (!raw) {
    return '';
  }
  const d = typeof raw === 'string' ? new Date(raw) : raw;
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  return d.toLocaleDateString('de-CH', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export const EenewsArticle = ({
  data,
  loading,
  showPaywall,
  hideContent,
  className,
  children,
}: BuilderArticleProps) => {
  const timeZone = useTimeZone();
  const {
    blocks: { Teaser },
    Share,
    ArticleSEO,
  } = useWebsiteBuilder();

  const article = data?.article;
  const firstTagId = article?.tags?.[0]?.id;

  const { data: relatedData } = useQuery(ArticleListDocument, {
    skip: !firstTagId,
    variables: {
      filter: {
        tags: firstTagId ? [firstTagId] : undefined,
        excludeIds: article?.id ? [article.id] : undefined,
      },
      take: 3,
    },
  });

  if (!article) {
    if (loading) {
      return null;
    }

    return (
      <Wrapper className={className}>
        <ContentUnavailable />
      </Wrapper>
    );
  }

  const latest = article.latest;
  const dateStr = formatDateDE(article.publishedAt, timeZone);
  const topicLabel = article.tags?.find(t => t.main)?.tag ?? undefined;
  const adsSuppressed = (article.tags ?? []).some(
    t => t.tag?.trim().toLowerCase() === PUBLIREPORTAGE_TAG
  );
  const authors = (latest.authors ?? [])
    .map(({ author }) => author)
    .filter(author => !author.hideOnArticle);
  const hero = latest.image ?? undefined;
  const heroCaption = (hero?.description ?? '')
    .trim()
    .replace(/©\s*$/, '')
    .trim();
  const heroCredit = hero?.source?.trim() ?? '';
  const url = article.url ?? '';
  const title = latest.title ?? '';
  const properties = (latest.properties ?? []).map(p => ({
    key: p.key,
    value: p.value,
    public: true,
  }));
  const relatedTeasers = (relatedData?.articles?.nodes ?? []).slice(0, 3);
  // The importer emits a TitleBlock mirroring the article title + lead. Those
  // are already rendered in the header above (from metadata), so drop the
  // TitleBlock from the body to avoid rendering title/lead twice.
  const bodyBlocks = (latest.blocks ?? []).filter(
    (b: { __typename?: string }) => b?.__typename !== 'TitleBlock'
  );

  return (
    <ArticlePropertiesContext.Provider value={properties}>
      <Wrapper className={className}>
        <ArticleSEO article={article} />

        <BackLink href="/">
          <MdChevronLeft size={18} />
          <Typography variant="pageCrumb">Zurück zur Übersicht</Typography>
        </BackLink>

        {latest.breaking && (
          <BreakingFlag>
            <BreakingBadge variant="teaserBadge">Breaking</BreakingBadge>
          </BreakingFlag>
        )}

        <Eyebrow>
          {topicLabel && (
            <Typography variant="articleEyebrow">{topicLabel}</Typography>
          )}
          {topicLabel && dateStr && <MetaSep>|</MetaSep>}
          {dateStr && (
            <Typography variant="articleEyebrow">{dateStr}</Typography>
          )}
        </Eyebrow>

        {latest.preTitle && (
          <PreTitle variant="articleEyebrow">{latest.preTitle}</PreTitle>
        )}

        <TitleLine variant="articleTitle">{title}</TitleLine>

        {latest.lead && (
          <LeadTop variant="articleLeadTop">{latest.lead}</LeadTop>
        )}

        {authors.length > 0 && false && (
          <Byline>
            {authors.map(author => (
              <BylineItem key={author.id}>
                <BylineName variant="teaserMeta">{author.name}</BylineName>
                {author.jobTitle && (
                  <BylineRole variant="articleCaption">
                    {author.jobTitle}
                  </BylineRole>
                )}
              </BylineItem>
            ))}
          </Byline>
        )}

        {hero && (
          <HeroFigure>
            <HeroFrame>
              <HeroImage
                image={hero}
                maxWidth={1200}
              />
            </HeroFrame>
            {(heroCaption || heroCredit) && (
              <HeroCaption variant="articleCaption">
                {heroCaption}
                {heroCredit && (
                  <HeroCredit>
                    {heroCaption ? ' ' : ''}© {heroCredit}
                  </HeroCredit>
                )}
              </HeroCaption>
            )}
          </HeroFigure>
        )}

        {!hideContent && (
          <ArticleAdsSuppressedContext.Provider value={adsSuppressed}>
            <Body>
              <Blocks
                blocks={bodyBlocks as unknown as FullBlockFragment[]}
                type="Article"
              />
            </Body>
          </ArticleAdsSuppressedContext.Provider>
        )}

        {showPaywall && article.paywall && (
          <Paywall
            {...article.paywall}
            hideContent={hideContent}
          />
        )}

        {children}

        <ArticleTrackingPixels trackingPixels={article.trackingPixels} />

        <ShareRow>
          <ShareLabel variant="pageEyebrow">Teilen</ShareLabel>
          <Share
            url={url}
            title={title}
          />
        </ShareRow>

        {!article.disableComments && (
          <CommentsSection>
            <CommentsTitle variant="sectionTitle">Kommentare</CommentsTitle>
            <CommentListContainer
              id={article.id}
              type={CommentItemType.Article}
            />
          </CommentsSection>
        )}
      </Wrapper>

      {relatedTeasers.length > 0 && (
        <Related>
          <RelatedTitle variant="sectionTitle">
            Das könnte Sie auch interessieren
          </RelatedTitle>
          <RelatedGrid>
            <WebsiteBuilderProvider blocks={{ Teaser: EenewsTeaser }}>
              {relatedTeasers.map((relatedArticle, idx) => (
                <Teaser
                  key={relatedArticle.id}
                  teaser={
                    {
                      __typename: 'ArticleTeaser',
                      style: 'DEFAULT',
                      image: null,
                      preTitle: null,
                      title: null,
                      lead: null,
                      article: relatedArticle,
                    } as unknown as FullTeaserFragment
                  }
                  index={idx}
                  blockStyle="RelatedGrid"
                  numColumns={3}
                  alignment={{
                    __typename: 'FlexAlignment',
                    i: String(idx),
                    x: 0,
                    y: 0,
                    w: 4,
                    h: 1,
                  }}
                />
              ))}
            </WebsiteBuilderProvider>
          </RelatedGrid>
        </Related>
      )}
    </ArticlePropertiesContext.Provider>
  );
};
