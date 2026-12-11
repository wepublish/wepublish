import styled from '@emotion/styled';
import { Typography } from '@mui/material';
import { BuilderTitleBlockProps } from '@wepublish/website/builder';
import { ElementType } from 'react';

import { responsiveSpace } from './layout';

export const WepTitleBlockWrapper = styled('div')(({ theme }) => [
  {
    display: 'grid',
    gridAutoRows: 'min-content',
    // On the 10 columns of the hero, the text a little narrower
    [theme.breakpoints.up('md')]: {
      maxWidth: `calc(100% * ${theme.layout.columns.intro})`,
    },
  },
  // The opening block of a page (or the intro of an article) leaves room below the navbar
  responsiveSpace(theme, 'paddingTop', theme.layout.space.pageTop),
]);

export const WepTitleBlockPreTitle = styled(Typography)<{
  component?: ElementType;
}>`
  margin: 0 0 ${({ theme }) => theme.spacing(2.5)};
`;

export const WepTitleBlockLead = styled(Typography)<{
  component?: ElementType;
}>`
  margin: ${({ theme }) => theme.spacing(5)} 0 0;
  // The page grows on large screens (xxxl), the lead stays as wide as on desktop
  max-width: ${({ theme }) =>
    `calc(${theme.breakpoints.values.lg}px * ${theme.layout.columns.intro})`};
`;

/**
 * The opening block of a page: the pre-title as plain text, the title in the
 * size of H1 and the lead in the size of the paragraph.
 */
export const WepTitleBlock = ({
  className,
  preTitle,
  title,
  lead,
}: BuilderTitleBlockProps) => (
  <WepTitleBlockWrapper className={className}>
    {preTitle && (
      <WepTitleBlockPreTitle
        variant="blockTitlePreTitle"
        component="p"
      >
        {preTitle}
      </WepTitleBlockPreTitle>
    )}

    <Typography variant="h1">{title}</Typography>

    {lead && (
      <WepTitleBlockLead
        variant="subtitle1"
        component="p"
      >
        {lead}
      </WepTitleBlockLead>
    )}
  </WepTitleBlockWrapper>
);
