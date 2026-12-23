import { CSSObject, Theme } from '@emotion/react';

/** The content of the design takes 10 of its 12 columns */
const contentColumns = 10;

/**
 * The content of the page (e.g. the hero) takes 10 of the 12 columns of the
 * design. The navbar and the bottom row of the logo band take all 12: one
 * column more on either side, as far as the page margin allows.
 *
 * `contentWidth` is the width of the 10 columns, `pageWidth` the width
 * of the whole page.
 */
export const extraColumn = (
  theme: Theme,
  contentWidth: string,
  pageWidth: string
) =>
  `max(0px, min(${contentWidth} / ${contentColumns}, (${pageWidth} - ${contentWidth}) / 2 - ${theme.spacing(3)}))`;

/** The widest the 10 columns get: lg, from xxxl wider (set by the global styles) */
export const contentMaxWidth = (theme: Theme) =>
  `var(--content-max-width, ${theme.breakpoints.values.lg}px)`;

/** The width of the 10 columns on a full width element of the page */
export const contentWidth = (theme: Theme) =>
  `min(100% - 2 * ${theme.spacing(3)}, ${contentMaxWidth(theme)})`;

/**
 * The inline padding of a full width element (navbar, footer) whose content
 * takes all 12 columns
 */
export const pageInlinePadding = (theme: Theme) =>
  `calc((100% - ${contentWidth(theme)}) / 2 - ${extraColumn(theme, contentWidth(theme), '100%')})`;

/** From lg, an element of the content takes all 12 columns, as wide as the navbar */
export const fullGridBleed = (theme: Theme): CSSObject => ({
  [theme.breakpoints.up('lg')]: {
    marginInline: `calc(-1 * ${extraColumn(theme, '100%', '100vw')})`,
  },
});

/**
 * Paints `color` over the full viewport width (and `top` above the element)
 * without changing the layout of the centred page column.
 */
export const fullBleedBackground = (color: string, top = '0px'): CSSObject => ({
  backgroundColor: color,
  boxShadow: `0 0 0 100vmax ${color}`,
  clipPath: `inset(calc(-1 * ${top}) -100vmax 0)`,
});
