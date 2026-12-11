import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import {
  BaseTeaser,
  TeaserPreTitle,
  TeaserPreTitleWrapper,
  TeaserTime,
} from '@wepublish/block-content/website';
import { BuilderTeaserProps } from '@wepublish/website/builder';

/**
 * The accent line with its tab on every teaser, also on one without a
 * pre-title. The shared teaser draws a black line there, which disappears on
 * the black cover teaser; the site has always shown the accent line.
 */
const ZwoelfTeaserPreTitle = ({ preTitle }: { preTitle?: string | null }) => (
  <TeaserPreTitleWrapper>
    <Typography
      variant="teaserPretitle"
      component={TeaserPreTitle}
    >
      {preTitle}
    </Typography>
  </TeaserPreTitleWrapper>
);

const TeaserWithAccentLine = (props: BuilderTeaserProps) => (
  <BaseTeaser
    {...props}
    PreTitle={ZwoelfTeaserPreTitle}
  />
);

export const ZwoelfBaseTeaser = styled(TeaserWithAccentLine)`
  ${TeaserTime} {
    display: none;
  }
`;
