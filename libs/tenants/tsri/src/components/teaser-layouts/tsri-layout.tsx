import styled from '@emotion/styled';
import { isFilledTeaser } from '@wepublish/block-content/website';
import { FullFlexAlignmentFragment } from '@wepublish/website/api';
import {
  BuilderTeaserSlotsBlockProps,
  useWebsiteBuilder,
} from '@wepublish/website/builder';
import { PropsWithChildren } from 'react';

export enum TsriLayoutType {
  // basic teaser layouts
  FullsizeImage = 'T_FullsizeImage',
  NoImage = 'T_NoImage',
  NoImageAltColor = 'T_NoImageAltColor',
  TwoCol = 'T_TwoCol',
  TwoColAltColor = 'T_TwoColAltColor',
  XLFullsizeImage = 'T_XLFullsizeImage',

  // archive layouts
  ArchiveTopic = 'ArchiveTopic',
  ArchiveTopicWithTwoCol = 'ArchiveTopicWithTwoCol',
  ArchiveTopicAuthor = 'ArchiveTopicAuthor',

  // sidebar layouts
  DailyBriefing = 'SB_DailyBriefing',
  ShopProducts = 'SB_ShopProducts',
  Events = 'SB_Events',
  TsriLove = 'SB_TsriLove',

  // hero teaser layouts
  HeroTeaser = 'HeroTeaser',

  // compact news layouts
  CompactNews = 'CompactNews',

  // dossier layouts
  Dossier = 'Dossier',
  DossierImages = 'DossierImages',
}

export const TeaserLayoutWrapper = styled('div')`
  display: grid;
  align-items: stretch;
  list-style: none;
  margin: 0;
  padding: 0;
  grid-template-columns: unset;

  ${({ theme }) => theme.breakpoints.up('md')} {
    grid-template-columns: repeat(12, 1fr);
  }
`;

export const alignmentForTeaserBlock = (
  index: number,
  count?: number
): FullFlexAlignmentFragment => {
  const alignment = {
    __typename: 'FlexAlignment' as const,
    i: index.toString(),
    h: 1, // how many rows high
    w: 4, // how many columns wide
    x: 0, // starting column - 1
    y: 0, // starting row - 1
  };
  return {
    ...alignment,
    x: (index % 3) * alignment.w,
    y: Math.floor(index / 3),
  };
};

export const TeaserSlots = ({
  teasers,
  className,
  alignmentForTeaserBlock,
  teaserBlockStyleByIndex,
  blockStyle,
  children,
}: PropsWithChildren<
  BuilderTeaserSlotsBlockProps & {
    alignmentForTeaserBlock: (
      index: number,
      count?: number
    ) => FullFlexAlignmentFragment;
    teaserBlockStyleByIndex?: (index: number, count?: number) => string;
  }
>) => {
  const {
    blocks: { Teaser },
  } = useWebsiteBuilder();

  const filledTeasers = teasers.filter(isFilledTeaser);

  return (
    <TeaserLayoutWrapper className={className}>
      {children}
      {filledTeasers.map((teaser, index) => (
        <Teaser
          key={index}
          index={index}
          teaser={teaser}
          alignment={alignmentForTeaserBlock(index, filledTeasers.length)}
          blockStyle={
            (teaserBlockStyleByIndex &&
              teaserBlockStyleByIndex(index, filledTeasers.length)) ||
            blockStyle
          }
        />
      ))}
    </TeaserLayoutWrapper>
  );
};
