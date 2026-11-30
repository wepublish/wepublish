import { CSSObject, Theme } from '@emotion/react';
import styled from '@emotion/styled';

import type { ResponsiveSpacing } from '../mui-augmentation';

export type { ResponsiveSpacing };

/**
 * Sets `cssProperty` to a spacing of the theme for each breakpoint of `space`,
 * the smallest without media query. `format` wraps each spacing, e.g. in a calc.
 */
export const responsiveSpace = (
  theme: Theme,
  cssProperty: string,
  space: ResponsiveSpacing,
  format: (spacing: string) => string = spacing => spacing
): CSSObject =>
  theme.breakpoints.keys.reduce<CSSObject>((style, key) => {
    const factor = space[key];

    if (factor === undefined) {
      return style;
    }

    const declaration = { [cssProperty]: format(theme.spacing(factor)) };

    return key === 'xs' ?
        { ...style, ...declaration }
      : { ...style, [theme.breakpoints.up(key)]: declaration };
  }, {});

/**
 * The parts of a page (title, lists, pagination) one below the other, with
 * room above the footer. The title block leaves the room below the navbar.
 */
export const PageLayout = styled('div', {
  // Emotion only renders another element (`as`) when it does not forward it
  shouldForwardProp: prop => prop !== 'gap' && prop !== 'as',
})<{ gap?: 'page' | 'section' }>(({ theme, gap = 'page' }) => [
  {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  responsiveSpace(
    theme,
    'gap',
    gap === 'section' ? theme.layout.space.section : theme.layout.space.pageGap
  ),
  responsiveSpace(theme, 'paddingBottom', theme.layout.space.pageBottom),
]);

/** A block of a page: its title above its content */
export const BlockSection = styled('section')(({ theme }) => [
  {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
  },
  responsiveSpace(theme, 'gap', theme.layout.space.section),
]);

/** The pagination below a list, on the right */
export const PaginationBar = styled('div')`
  display: flex;
  justify-content: flex-end;
`;
