import styled from '@emotion/styled';
import { hasBlockStyle } from '@wepublish/block-content/website';
import { BuilderTeaserProps } from '@wepublish/website/builder';
import { allPass } from 'ramda';

import { TeaserTwoCol } from './teaser-two-col';
import { TeaserContentWrapper } from './tsri-teaser';
import { TsriTeaserType } from './tsri-teaser-type';

export const isTeaserTwoColAltColor = allPass([
  ({ blockStyle }: BuilderTeaserProps) =>
    hasBlockStyle(TsriTeaserType.TwoColAltColor)({ blockStyle }),
]);

export const TeaserTwoColAltColor = styled(TeaserTwoCol)`
  ${TeaserContentWrapper} {
    background: linear-gradient(
      to bottom,
      ${({ theme }) => theme.palette.primary.main},
      color-mix(
        in srgb,
        ${({ theme }) => theme.palette.common.white} 60%,
        ${({ theme }) => theme.palette.primary.main}
      )
    );
  }
`;
