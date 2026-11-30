import { CSSObject } from '@emotion/react';
import styled from '@emotion/styled';
import {
  hasBlockStyle,
  isFilledTeaser,
  selectTeaserImage,
  selectTeaserLead,
  selectTeaserPreTitle,
  selectTeaserTarget,
  selectTeaserTitle,
  selectTeaserUrl,
} from '@wepublish/block-content/website';
import { FullTeaserFragment } from '@wepublish/website/api';
import {
  BuilderTeaserSlotsBlockProps,
  Button,
  Link,
} from '@wepublish/website/builder';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { BlockHeader } from '../block-header';
import { WepBlockStyles } from '../block-styles/wep-block-styles';
import { CardImage } from '../latest-news/latest-news';
import { BlockSection } from '../layout';

export const isOffers = ({
  blockStyle,
}: Pick<BuilderTeaserSlotsBlockProps, 'blockStyle'>) =>
  hasBlockStyle(WepBlockStyles.Offers)({ blockStyle });

export const OffersWrapper = styled(BlockSection)``;

export const OffersList = styled('div')`
  display: grid;
  gap: ${({ theme }) => theme.spacing(6, 3.75)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  }
`;

// The button sits at the bottom, so that the buttons of offers next to each other line up
export const OffersOffer = styled('article')`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
`;

export const OffersImage = styled(CardImage)`
  margin-bottom: ${({ theme }) => theme.spacing(4.375)};
`;

export const OffersTitle = styled('h3')`
  ${({ theme }) => theme.typography.h3 as CSSObject}
  margin: ${({ theme }) => theme.spacing(0, 0, 2.5)};
`;

export const OffersText = styled('p')`
  ${({ theme }) => theme.typography.body1 as CSSObject}
  margin: 0;
`;

// Takes the free height of the offer, at least the room above the button
const OffersButtonSpace = styled('div')`
  flex-grow: 1;
  min-height: ${({ theme }) => theme.spacing(5)};

  ${({ theme }) => theme.breakpoints.up('md')} {
    min-height: ${({ theme }) => theme.spacing(7.5)};
  }
`;

const Offer = ({ teaser }: { teaser: FullTeaserFragment }) => {
  const { t } = useTranslation();
  const titleId = useId();
  const image = selectTeaserImage(teaser);
  const lead = selectTeaserLead(teaser);
  const url = selectTeaserUrl(teaser);

  return (
    <OffersOffer aria-labelledby={titleId}>
      {image && <OffersImage image={image} />}
      <OffersTitle id={titleId}>{selectTeaserTitle(teaser)}</OffersTitle>
      {lead && <OffersText>{lead}</OffersText>}

      {url && (
        <>
          <OffersButtonSpace />
          <Button
            variant="secondary"
            disableRipple
            LinkComponent={Link}
            href={url}
            target={selectTeaserTarget(teaser) ?? undefined}
          >
            {selectTeaserPreTitle(teaser) || t('offers.readMore')}
          </Button>
        </>
      )}
    </OffersOffer>
  );
};

/**
 * Offers next to each other: an optional image, the title, the text and a
 * button at the bottom, labelled with the pre-title or "Mehr erfahren".
 */
export const Offers = ({
  className,
  title,
  teasers,
}: BuilderTeaserSlotsBlockProps) => (
  <OffersWrapper className={className}>
    <BlockHeader title={title} />

    <OffersList>
      {teasers.filter(isFilledTeaser).map((teaser, index) => (
        <Offer
          key={index}
          teaser={teaser}
        />
      ))}
    </OffersList>
  </OffersWrapper>
);
