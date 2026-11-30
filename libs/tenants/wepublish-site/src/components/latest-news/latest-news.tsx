import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  joinAuthorNames,
  selectTeaserAuthors,
  selectTeaserDate,
  selectTeaserImage,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderImageProps,
  BuilderTeaserSlotsBlockProps,
  Image,
  Link,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { useId } from 'react';

import { BlockHeader, splitButtonTeaser } from '../block-header';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { BlockSection } from '../layout';

export type NewsCardSize = 'medium' | 'large';

const isSizeProp = (prop: string) => prop !== 'size';

export const isLatestNews = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.LatestNews)({ blockStyle });

export const LatestNewsWrapper = styled(BlockSection)``;

export const LatestNewsArticles = styled('div')`
  display: grid;
  // The columns never wider than the screen, even while an image is missing
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(6.25, 4.375)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
`;

export const LatestNewsArticle = styled('article')``;

export const NewsCardLink = styled(Link)`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing(3.75)};
`;

/** An image of a card (news, offers) in the proportions of the design */
export const CardImage = styled(Image)`
  width: 100%;
  aspect-ratio: 400 / 270;
  object-fit: cover;
`;

const LatestNewsText = styled('div', {
  shouldForwardProp: isSizeProp,
})<{ size?: NewsCardSize }>`
  display: grid;
  gap: ${({ theme, size }) => theme.spacing(size === 'large' ? 2.5 : 1.875)};
`;

const LatestNewsArticleTitle = styled('h3', {
  shouldForwardProp: isSizeProp,
})<{ size?: NewsCardSize }>`
  ${({ theme, size }) =>
    (size === 'large' ? theme.typography.h3 : theme.typography.h4) as CSSObject}
  margin: 0;
`;

export const LatestNewsMeta = styled('p')`
  ${({ theme }) => theme.typography.caption as CSSObject}
  margin: 0;
  color: ${({ theme }) => theme.palette.meta.main};
`;

/**
 * An article as card: the image, the title and "<authors>, <date>" below. A
 * large card (e.g. on the page of an author) has a larger title.
 */
export const NewsCard = ({
  className,
  size = 'medium',
  href,
  target,
  image,
  title,
  authors,
  date,
}: {
  className?: string;
  size?: NewsCardSize;
  href?: string | null;
  target?: string | null;
  image?: BuilderImageProps['image'] | null;
  title?: string | null;
  authors?: string[] | null;
  date?: string | null;
}) => {
  const { date: dateFormatter } = useWebsiteBuilder();
  const titleId = useId();

  const meta = [
    joinAuthorNames(authors ?? [], ', ', ', '),
    date && dateFormatter.format(new Date(date), false),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <LatestNewsArticle
      className={className}
      aria-labelledby={titleId}
    >
      <NewsCardLink
        href={href ?? undefined}
        target={target ?? undefined}
        color="inherit"
        underline="none"
      >
        {image && <CardImage image={image} />}

        <LatestNewsText size={size}>
          <LatestNewsArticleTitle
            id={titleId}
            size={size}
          >
            {title}
          </LatestNewsArticleTitle>
          {meta && <LatestNewsMeta>{meta}</LatestNewsMeta>}
        </LatestNewsText>
      </NewsCardLink>
    </LatestNewsArticle>
  );
};

const LatestNewsTeaser = ({ teaser }: { teaser: FullTeaserFragment }) => (
  <NewsCard
    href={selectTeaserUrl(teaser)}
    target={selectTeaserTarget(teaser)}
    image={selectTeaserImage(teaser)}
    title={selectTeaserTitle(teaser)}
    authors={selectTeaserAuthors(teaser)}
    date={selectTeaserDate(teaser)}
  />
);

/**
 * The latest articles below the title of the block. A custom teaser without
 * image is the button next to the title (e.g. "Alle anzeigen"), with its
 * pre-title as label.
 */
export const LatestNews = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => {
  const { entries: articles, button } = splitButtonTeaser(teasers);

  return (
    <LatestNewsWrapper className={className}>
      <BlockHeader
        title={title}
        button={button}
      />

      <LatestNewsArticles>
        {articles.map((teaser, index) => (
          <LatestNewsTeaser
            key={index}
            teaser={teaser}
          />
        ))}
      </LatestNewsArticles>
    </LatestNewsWrapper>
  );
};
