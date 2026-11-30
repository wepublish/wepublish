import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  isFilledTeaser,
  selectTeaserImage,
  selectTeaserPreTitle,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderTeaserSlotsBlockProps,
  Button,
  Image,
  Link,
} from '@wepublish/website/builder';

import { BlockHeader } from '../block-header';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { BlockSection } from '../layout';
import { fullGridBleed } from '../page-columns';

// Sizes of the Figma design (file "Website", component "Teaser Card")
/** The narrowest a card gets next to another one */
const cardMinWidth = 600;
const illustrationWidth = { xs: 110, sm: 196 };

export const isTeaserCards = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.TeaserCards)({ blockStyle });

// All 12 columns, as wide as the navbar
export const TeaserCardsWrapper = styled(BlockSection)`
  ${({ theme }) => fullGridBleed(theme)}
`;

// Next to each other only where each card has room for the illustration and
// the title (from about 1300px), below each other otherwise
export const TeaserCardList = styled('div')`
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(min(100%, ${cardMinWidth}px), 1fr)
  );
  gap: ${({ theme }) => theme.spacing(3.75)};
`;

export const TeaserCardWrapper = styled('article')`
  display: grid;
  grid-template-columns: minmax(0, ${illustrationWidth.xs}px) minmax(0, 1fr);
  align-items: center;
  gap: ${({ theme }) => theme.spacing(3)};
  padding: ${({ theme }) => theme.spacing(3.125)};
  border-radius: ${({ theme }) => theme.layout.radius.card}px;
  background-color: ${({ theme }) => theme.palette.primary.light};

  ${({ theme }) => theme.breakpoints.up('sm')} {
    grid-template-columns: minmax(0, ${illustrationWidth.sm}px) minmax(0, 1fr);
    gap: ${({ theme }) => theme.spacing(6.25)};
  }
`;

export const TeaserCardImage = styled(Image)`
  width: 100%;
  height: auto;
  object-fit: contain;
`;

// Right of the illustration, also when the card has none
export const TeaserCardContent = styled('div')`
  grid-column: 2;
  display: grid;
  justify-items: start;
  gap: ${({ theme }) => theme.spacing(5)};
`;

export const TeaserCardTitle = styled('h2')`
  ${({ theme }) => theme.typography.h3 as CSSObject}
  margin: 0;
`;

/**
 * An illustration next to the title and a button. The pre-title of the
 * teaser is the label of the button.
 */
export const TeaserCard = ({ teaser }: { teaser: FullTeaserFragment }) => {
  const title = selectTeaserTitle(teaser);
  const label = selectTeaserPreTitle(teaser);
  const href = selectTeaserUrl(teaser);
  const target = selectTeaserTarget(teaser) ?? undefined;
  const image = selectTeaserImage(teaser);

  return (
    <TeaserCardWrapper>
      {image && <TeaserCardImage image={image} />}

      <TeaserCardContent>
        {title && <TeaserCardTitle>{title}</TeaserCardTitle>}

        {href && label && (
          <Button
            variant="secondary"
            disableRipple
            LinkComponent={Link}
            href={href}
            target={target}
          >
            {label}
          </Button>
        )}
      </TeaserCardContent>
    </TeaserCardWrapper>
  );
};

/** Cards next to or below each other, each with an illustration */
export const TeaserCards = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => (
  <TeaserCardsWrapper className={className}>
    <BlockHeader title={title} />

    <TeaserCardList>
      {teasers.filter(isFilledTeaser).map((teaser, index) => (
        <TeaserCard
          key={index}
          teaser={teaser}
        />
      ))}
    </TeaserCardList>
  </TeaserCardsWrapper>
);
