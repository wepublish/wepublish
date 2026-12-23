import { CSSObject, Theme } from '@emotion/react';
import styled from '@emotion/styled';
import { Container } from '@mui/material';

import { responsiveSpace, ResponsiveSpacing } from './layout';
import { contentMaxWidth } from './page-columns';

/**
 * The column of a block of a page: as wide as the hero (`full`), the column
 * of a text to read (`text`) or a little narrower than the hero (`narrow`)
 */
export type PageColumn = 'full' | 'text' | 'narrow';

/**
 * The room above a block of a page instead of the gap between the blocks
 * (`flush` overlaps the block above by 1px against a hairline seam)
 */
export type BlockSpace =
  | 'heroLinks'
  | 'homeBlock'
  | 'afterLogoBand'
  | 'networkAfterNews'
  | 'videoAfterText'
  | 'flush';

// Spaces of single places of the design, in theme.spacing factors
const spaces: Record<
  Exclude<BlockSpace, 'heroLinks' | 'homeBlock' | 'flush'>,
  ResponsiveSpacing
> = {
  // The first block after the hero (which ends with the logo band): 60 / 180px
  afterLogoBand: { xs: 7.5, md: 22.5, lg: 22.5 },
  // The news of the network belong to the news of We.Publish above them: 60 / 120px
  networkAfterNews: { xs: 7.5, md: 15 },
  // A video right below its text (its title): 30 / 60px
  videoAfterText: { xs: 3.75, md: 7.5 },
};

/** Replaces the gap between the blocks (`--block-gap`) above a block with `space` */
export const blockSpaceStyle = (
  theme: Theme,
  space?: BlockSpace
): CSSObject => {
  if (!space) {
    return {};
  }

  if (space === 'flush') {
    return { marginTop: 'calc(-1px - var(--block-gap))' };
  }

  return responsiveSpace(
    theme,
    'marginTop',
    space === 'heroLinks' || space === 'homeBlock' ?
      theme.layout.space[space]
    : spaces[space],
    spacing => `calc(${spacing} - var(--block-gap))`
  );
};

const columnStyle = (theme: Theme, column: PageColumn): CSSObject => {
  const max = contentMaxWidth(theme);
  const columns: Record<PageColumn, string> = {
    full: `minmax(auto, ${max})`,
    // In the middle, the share of the text of the hero columns
    text: `minmax(0, calc(min(100%, ${max}) * ${theme.layout.columns.text}))`,
    narrow: `minmax(auto, calc(${max} - ${theme.spacing(16)}))`,
  };

  return {
    gridTemplateColumns: columns.full,
    [theme.breakpoints.up('md')]: { gridTemplateColumns: columns[column] },
  };
};

const responsiveMaxWidthNone = (theme: Theme): CSSObject =>
  Object.fromEntries(
    theme.breakpoints.keys.map(key => [
      theme.breakpoints.up(key),
      { maxWidth: 'none' },
    ])
  );

/** The container of a block of a page, in the middle of the full page width */
export const MainSpacer = styled(Container, {
  shouldForwardProp: prop => prop !== 'column' && prop !== 'space',
})<{ column?: PageColumn; space?: BlockSpace }>(
  ({ theme, column = 'full', space }) => [
    {
      display: 'grid',
      gap: theme.spacing(5),
      justifyContent: 'center',
      [theme.breakpoints.up('md')]: { gap: theme.spacing(10) },
    },
    // The column sets the width, not the breakpoints of the container (the
    // MuiContainer override of the theme sets its max-width per breakpoint)
    responsiveMaxWidthNone(theme),
    columnStyle(theme, column),
    blockSpaceStyle(theme, space),
  ]
);
