import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  isFilledTeaser,
  selectTeaserImage,
  selectTeaserLead,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderTeaserSlotsBlockProps,
  Image,
  Link,
} from '@wepublish/website/builder';
import { useId } from 'react';

import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { BlockSection } from '../layout';

// The tile of the medium in the design (Figma "Website", "Netzwerk")
const tileWidth = 120;
const tileHeight = 91;

export const isNetworkNews = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.NetworkNews)({ blockStyle });

export const NetworkNewsWrapper = styled(BlockSection)``;

// Smaller than the title of the news of We.Publish above it (H4 instead of H3)
export const NetworkNewsTitle = styled('h2')`
  ${({ theme }) => theme.typography.h4 as CSSObject}
  margin: 0;
`;

export const NetworkNewsList = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(4, 4.375)};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: ${({ theme }) => theme.spacing(7.5)};
  }

  // Four next to each other only where the titles have room for it
  ${({ theme }) => theme.breakpoints.up('xl')} {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
`;

export const NetworkNewsItem = styled('article')``;

export const NetworkNewsLink = styled(Link)`
  display: grid;
  grid-template-columns: ${tileWidth}px minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.spacing(1.875)};
`;

// The image from the editor is the whole tile: the logo on the colour of the medium
export const NetworkNewsTile = styled('div')`
  height: ${tileHeight}px;
  overflow: hidden;
  background-color: ${({ theme }) => theme.palette.primary.light};
`;

export const NetworkNewsLogo = styled(Image)`
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

export const NetworkNewsText = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(1.25)};
`;

// "H5" of the design: as small as the date, so that four fit next to each other
export const NetworkNewsItemTitle = styled('h3')`
  ${({ theme }) => theme.typography.h5 as CSSObject}
  margin: 0;
`;

export const NetworkNewsDate = styled('p')`
  ${({ theme }) => theme.typography.captionSmall as CSSObject}
  margin: 0;
  color: ${({ theme }) => theme.palette.meta.main};
`;

const NetworkNewsTeaser = ({ teaser }: { teaser: FullTeaserFragment }) => {
  const titleId = useId();
  const image = selectTeaserImage(teaser);
  const date = selectTeaserLead(teaser);

  return (
    <NetworkNewsItem aria-labelledby={titleId}>
      <NetworkNewsLink
        href={selectTeaserUrl(teaser) ?? undefined}
        target={selectTeaserTarget(teaser) ?? undefined}
        color="inherit"
        underline="none"
      >
        <NetworkNewsTile>
          {image && <NetworkNewsLogo image={image} />}
        </NetworkNewsTile>

        <NetworkNewsText>
          <NetworkNewsItemTitle id={titleId}>
            {selectTeaserTitle(teaser)}
          </NetworkNewsItemTitle>
          {date && <NetworkNewsDate>{date}</NetworkNewsDate>}
        </NetworkNewsText>
      </NetworkNewsLink>
    </NetworkNewsItem>
  );
};

/**
 * News from the media of the network: the image of the teaser as a tile (the
 * logo of the medium on its colour), the title and the date (the lead).
 */
export const NetworkNews = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => (
  <NetworkNewsWrapper className={className}>
    {title && <NetworkNewsTitle>{title}</NetworkNewsTitle>}

    <NetworkNewsList>
      {teasers.filter(isFilledTeaser).map((teaser, index) => (
        <NetworkNewsTeaser
          key={index}
          teaser={teaser}
        />
      ))}
    </NetworkNewsList>
  </NetworkNewsWrapper>
);
