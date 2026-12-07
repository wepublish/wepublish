import { CSSObject } from '@emotion/react';
import { createTheme, Theme, ThemeOptions } from '@mui/material';
import { alpha, Breakpoint, createBreakpoints } from '@mui/system';
import { responsiveProperty, theme as WePTheme } from '@wepublish/ui';
import { Archivo, Bricolage_Grotesque, Space_Mono } from 'next/font/google';
import { mergeDeepRight, reduce } from 'ramda';
import { PartialDeep } from 'type-fest';

const mergeDeepAll = reduce(mergeDeepRight, {});

// Typefaces from the Figma design (file "Website", frame "Fonts")
const bricolageGrotesque = Bricolage_Grotesque({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
});

const archivo = Archivo({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
});

const spaceMono = Space_Mono({
  weight: ['400', '700'],
  subsets: ['latin'],
  display: 'swap',
  preload: true,
});

const headingFont = [bricolageGrotesque.style.fontFamily, 'sans-serif'].join(
  ','
);
const bodyFont = [archivo.style.fontFamily, 'sans-serif'].join(',');
const monoFont = [spaceMono.style.fontFamily, 'monospace'].join(',');

// lg is the content width of the design (10 of its 12 columns). The network
// news get a second column from xl, the navbar its widest layout from xxl.
// From xxxl (wider than a 13" laptop) the page and its title grow once more.
const breakPointValues = {
  xs: 0,
  sm: 600,
  md: 900,
  lg: 1133,
  xl: 1250,
  xxl: 1440,
  xxxl: 1600,
};

// Text styles of the Figma design. All sizes are scaled down by 20/22 so that
// Text is 1.25rem on desktop. The design only has desktop sizes (lg and up);
// md is a step between them and the mobile sizes (xs). The title gets one more
// step for tablets (sm).
const textStyle = (
  fontFamily: string,
  fontWeight: number,
  lineHeight: number,
  fontSizes: { xs: number; sm?: number; md: number; lg: number; xxxl?: number }
) => ({
  fontFamily,
  fontWeight,
  lineHeight,
  letterSpacing: 0,
  ...responsiveProperty({
    cssProperty: 'fontSize',
    unit: 'rem',
    breakpoints: breakPointValues,
    values: fontSizes,
  }),
});

// Read through the theme (typography h1–h4, subtitle1, body1, caption), never imported
const designText = {
  // Large screens (xxxl): a bigger title and headings, the text as on desktop
  h1: textStyle(headingFont, 800, 1.2, {
    xs: 33,
    sm: 40,
    md: 46,
    lg: 60,
    xxxl: 72,
  }),
  h2: textStyle(headingFont, 800, 1.3, { xs: 25, md: 34, lg: 42, xxxl: 48 }),
  h3: textStyle(headingFont, 600, 1.3, { xs: 22, md: 26, lg: 29 }),
  h4: textStyle(headingFont, 600, 1.3, { xs: 18, md: 20, lg: 22 }),
  paragraph: textStyle(bodyFont, 400, 1.5, { xs: 18, md: 21, lg: 25 }),
  text: textStyle(bodyFont, 400, 1.5, { xs: 16, md: 18, lg: 20 }),
  textSmallMono: textStyle(monoFont, 400, 1.5, { xs: 15, md: 16, lg: 16 }),
};

const colors = {
  primary: {
    main: '#EB5851', // ORANGE, used for navbar bg
    light: '#EFF9F0', // MINT, used for teaser bg
    dark: '#210115', // DARK_GREY, used for footer bg
    contrastText: '#ffffff',
  },
  secondary: {
    main: '#F3FF89',
    light: '#E7FF04', // link-button main background
    dark: '#2B4E47',
    contrastText: '#ffffff',
  },
  common: {
    black: '#000000',
    white: '#ffffff',
  },
  background: {
    default: '#ffffff',
    paper: '#ffffff',
  },
  // Backgrounds of the attention catcher (lowercase, the specs compare them as text)
  rose: '#f3d5e1',
  blue: '#87f5fb',
  // Dates, labels and dividers
  meta: '#888888',
  // The hover of the black (primary) button
  blackHover: '#313131',
};

// Layout tokens of the design, in theme.spacing factors (8px)
const layout = {
  columns: {
    intro: 1140 / 1273,
    quote: 1010 / 1273,
    text: 750 / 1273,
  },
  space: {
    // A title block below the navbar: 60 / 100px
    pageTop: { md: 7.5, lg: 12.5 },
    // Above the footer: 40 / 96 / 156px (180px in the design, 24px of them are below the page already)
    pageBottom: { xs: 5, md: 12, lg: 19.5 },
    // Between the parts of an overview page: 64 / 120px
    pageGap: { xs: 8, md: 15 },
    // Between the title of a block and its content: 40 / 60px
    section: { xs: 5, md: 7.5 },
    // Between the blocks of a page: 40 / 120px
    block: { xs: 5, md: 15 },
    // Between the blocks of a page with a hero: 60 / 180 / 250px
    homeBlock: { xs: 7.5, md: 22.5, lg: 31.25 },
    // From the hero to the hero links: 40 / 120px
    heroLinks: { xs: 5, md: 15 },
  },
  radius: { card: 20, pill: 999 },
  borderWidth: { thin: 1, thick: 1.5 },
  // Wider pages on large screens, like steady.page or ghost.org
  wideContentWidth: 1320,
} satisfies Theme['layout'];

/**
 * A responsive style that applies from `breakpoint` up, its media queries up to
 * there merged into one: the call to action changes its look at lg without
 * nesting media queries.
 */
const fromBreakpoint = (
  theme: Theme,
  style: CSSObject,
  breakpoint: Breakpoint
): CSSObject => {
  const { keys, up } = theme.breakpoints;
  const index = keys.indexOf(breakpoint);
  const base = Object.fromEntries(
    Object.entries(style).filter(([key]) => !key.startsWith('@media'))
  );

  return Object.fromEntries([
    [
      up(breakpoint),
      keys
        .slice(0, index + 1)
        .reduce<CSSObject>(
          (flat, key) => ({ ...flat, ...(style[up(key)] as CSSObject) }),
          base
        ),
    ],
    ...keys
      .slice(index + 1)
      .filter(key => style[up(key)])
      .map(key => [up(key), style[up(key)]]),
  ]);
};

// Button variants of the Figma design (file "Website", component "Button")
const buttonBase = (theme: Theme): CSSObject => ({
  minWidth: 0,
  borderRadius: theme.shape.borderRadius,
  textTransform: 'none',
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  boxShadow: 'none',
  '&:hover': {
    textDecoration: 'none',
    boxShadow: 'none',
  },
  // ButtonBase removes the outline and the buttons have no ripple
  '&.Mui-focusVisible': {
    outline: '2px solid',
    outlineColor: theme.palette.common.black,
    outlineOffset: 2,
  },
});

/** Black button ("Primary"), e.g. "Demo buchen" in the hero */
const primaryButton = (theme: Theme): CSSObject => ({
  ...(theme.typography.body1 as CSSObject),
  padding: theme.spacing(1.875, 3.75),
  backgroundColor: theme.palette.common.black,
  color: theme.palette.common.white,
  '&:hover': {
    backgroundColor: colors.blackHover,
  },
  '&:active': {
    backgroundColor: theme.palette.common.black,
  },
});

const outlinedButton = (theme: Theme): CSSObject => ({
  border: `${theme.layout.borderWidth.thick}px solid currentColor`,
  backgroundColor: 'transparent',
  color: theme.palette.common.black,
  '&:hover': {
    backgroundColor: theme.palette.action.hover,
  },
  '&:active': {
    backgroundColor: alpha(
      theme.palette.common.black,
      theme.palette.action.activatedOpacity
    ),
  },
});

/** Outlined button as large as the primary one ("Secondary"), e.g. in the teaser cards */
const secondaryButton = (theme: Theme): CSSObject => ({
  ...(theme.typography.body1 as CSSObject),
  padding: theme.spacing(1.875, 3.75),
  ...outlinedButton(theme),
});

/** Outlined button in the mono font ("Tertiary"), e.g. "We.Start" */
const tertiaryButton = (theme: Theme): CSSObject => ({
  ...(theme.typography.caption as CSSObject),
  display: 'inline-flex',
  alignItems: 'center',
  gap: theme.spacing(1.875),
  padding: theme.spacing(0.875, 1.875),
  ...outlinedButton(theme),
});

const {
  palette: { augmentColor },
  breakpoints,
} = WePTheme;

const theme = createTheme(WePTheme, {
  breakpoints: createBreakpoints({
    values: breakPointValues,
  }),
  shape: {
    borderRadius: 3,
  },
  layout,
  palette: {
    common: {
      black: colors.common.black,
      white: colors.common.white,
    },
    primary: augmentColor({
      color: {
        main: colors.primary.main,
        light: colors.primary.light,
        dark: colors.primary.dark,
        contrastText: colors.primary.contrastText,
      },
    }),
    secondary: augmentColor({
      color: {
        main: colors.secondary.main,
        light: colors.secondary.light,
        dark: colors.secondary.dark,
        contrastText: colors.secondary.contrastText,
      },
    }),
    rose: augmentColor({ color: { main: colors.rose }, name: 'rose' }),
    blue: augmentColor({ color: { main: colors.blue }, name: 'blue' }),
    // Not text.secondary: the grey is too light for the text of shared components
    meta: augmentColor({ color: { main: colors.meta }, name: 'meta' }),
    // createTheme does not derive these from the opacities again
    action: {
      hoverOpacity: 0.05,
      hover: alpha(colors.common.black, 0.05),
      activatedOpacity: 0.1,
      hoverOnDark: alpha(colors.common.white, 0.1),
      activeOnDark: alpha(colors.common.white, 0.2),
    },
  },
  typography: {
    // headings
    ...{
      h1: {
        ...designText.h1,
        textTransform: 'none',
      },
      h2: {
        ...designText.h2,
        textTransform: 'none',
      },
      h3: {
        ...designText.h3,
        textTransform: 'none',
      },
      h4: {
        ...designText.h4,
        textTransform: 'none',
      },
      // The titles of the network news
      h5: {
        ...textStyle(headingFont, 600, 1.5, { xs: 16, md: 16, lg: 16 }),
        textTransform: 'none',
      },
      h6: {
        fontFamily: headingFont,
      },
      blockTitlePreTitle: {
        ...designText.text,
        backgroundColor: 'transparent',
        padding: 0,
      },
      subtitle1: {
        ...designText.paragraph,
        fontStyle: 'normal',
      },
      subtitle2: {
        ...designText.paragraph,
        fontStyle: 'normal',
      },
    },
    // body
    ...{
      body1: designText.text,
      body2: designText.text,
    },
    button: {
      fontFamily: bodyFont,
    },
    overline: {
      fontFamily: bodyFont,
    },
    // image
    ...{
      caption: designText.textSmallMono,
      // The dates of the network news
      captionSmall: textStyle(monoFont, 400, 1.5, { xs: 14, md: 14, lg: 14 }),
    },
    // break block
    ...{
      blockBreakTitle: {
        ...designText.h2,
        textTransform: 'none',
        [breakpoints.up('xs')]: {
          fontStyle: 'normal',
        },
      },
      blockBreakBody: designText.paragraph,
    },
    // BlockQuote
    ...{
      blockQuote: {
        ...designText.h3,
        fontStyle: 'normal',
        textAlign: 'left',
      },
    },
    // Footer
    ...{
      categoryLinkTitle: {
        ...designText.textSmallMono,
        color: colors.common.white,
        display: 'inline-block',
        whiteSpace: 'nowrap',
        margin: 0,
        padding: '0 0.3rem',
      },
      categoryLinkList: {
        listStyle: 'none',
        margin: 0,
        padding: 0,
      },
      categoryLinkItem: {
        listStyle: 'none',
        margin: 0,
        padding: 0,
        lineHeight: 0,
      },
      categoryAddress: {
        display: 'block',
        margin: 0,
        padding: 0,
      },
      categoryAddressText: {
        ...designText.text,
        color: colors.common.white,
        fontStyle: 'normal',
      },
    },
    // TeaserSlots
    teaserSlotsTitle: {
      fontFamily: headingFont,
      fontWeight: 400,
      color: colors.common.black,
      textTransform: 'none',
      textAlign: 'left',
      padding: 0,
      margin: 0,
      gridColumn: '-1 / 1',
      ...mergeDeepAll([
        responsiveProperty({
          cssProperty: 'fontSize',
          unit: 'rem',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 24,
            md: 28,
          },
        }),
      ]),
    },
    // Teaser
    ...{
      teaserTitle: {
        fontFamily: headingFont,
        backgroundColor: 'transparent',
        margin: 0,
        padding: 0,
        marginBottom: 0,
        textAlign: 'left',
        textTransform: 'none',
        fontWeight: 500,
        lineHeight: 1.3,
        ...mergeDeepAll([
          responsiveProperty({
            cssProperty: 'fontSize',
            unit: 'px',
            breakpoints: WePTheme.breakpoints.values,
            values: {
              xs: 24,
              md: 38,
            },
          }),
        ]),
      },
      teaserPretitle: {
        fontFamily: bodyFont,
        color: colors.common.white,
        backgroundColor: colors.common.black,
        fontSize: '1rem',
        lineHeight: 1.2,
        fontWeight: 400,
        padding: '0.5rem 1rem',
        borderRadius: '3px',
        display: 'inline-block',
      },
      teaserLead: {
        fontFamily: bodyFont,
        lineHeight: 1.5,
        fontWeight: 300,
        padding: 0,
        margin: 0,
        marginBottom: 0,
        backgroundColor: 'transparent',
        color: colors.common.black,
        ...mergeDeepAll([
          responsiveProperty({
            cssProperty: 'fontSize',
            unit: 'px',
            breakpoints: WePTheme.breakpoints.values,
            values: {
              xs: 16,
              md: 18,
            },
          }),
        ]),
      },
      teaserMeta: {
        ...designText.textSmallMono,
        backgroundColor: colors.common.white,
        margin: 0,
        padding: '0 1.5rem',
      },
    },
  },
  components: {
    MuiTypography: {
      defaultProps: {
        variantMapping: {
          // Footer / Header
          categoryLinkList: 'ul',
          categoryLinkItem: 'li',
          categoryLinkTitle: 'h6',
          categoryAddress: 'address',
          categoryAddressText: 'p',
          // Table of Contents - RichText
          tocHeading: 'div',
          tocDetails: 'div',
          ulToc: 'ul',
          liToc: 'li',
          // Downloads - CollapsibleRichText
          ulDownloads: 'ul',
          liDownloads: 'li',
          teaserSlotsTitle: 'h2',
          captionSmall: 'p',
        },
      },
    },
    MuiButton: {
      variants: [
        {
          props: { variant: 'primary' },
          style: ({ theme }: { theme: Theme }) => [
            buttonBase(theme),
            primaryButton(theme),
          ],
        },
        {
          props: { variant: 'secondary' },
          style: ({ theme }: { theme: Theme }) => [
            buttonBase(theme),
            secondaryButton(theme),
          ],
        },
        {
          props: { variant: 'tertiary' },
          style: ({ theme }: { theme: Theme }) => [
            buttonBase(theme),
            tertiaryButton(theme),
          ],
        },
        // On a dark surface (footer, logo band): white like the text around it
        {
          props: { variant: 'tertiary', color: 'inherit' },
          style: ({ theme }: { theme: Theme }) => ({
            color: 'inherit',
            '&:hover': {
              backgroundColor: theme.palette.action.hoverOnDark,
            },
            '&:active': {
              backgroundColor: theme.palette.action.activeOnDark,
            },
            '&.Mui-focusVisible': {
              outlineColor: 'currentColor',
            },
          }),
        },
        // The call to action of the navbar: primary in the menu of small
        // screens, tertiary in the bar of large ones
        {
          props: { variant: 'cta' },
          style: ({ theme }: { theme: Theme }) => [
            buttonBase(theme),
            primaryButton(theme),
            fromBreakpoint(theme, tertiaryButton(theme), 'lg'),
          ],
        },
      ],
    },
    MuiLink: {
      styleOverrides: {
        // Black unless the link has its own colour, underlined on hover unless
        // it has no underline
        root: {
          textDecorationThickness: '1px',
          variants: [
            {
              props: { color: 'primary' },
              style: {
                color: colors.common.black,
                textDecorationColor: 'currentColor',
              },
            },
            {
              props: ({ ownerState }: { ownerState: { underline?: string } }) =>
                ownerState.underline !== 'none',
              style: {
                '&:hover': {
                  textDecoration: 'underline',
                  textDecorationThickness: '2px',
                },
              },
            },
          ],
        },
      },
      variants: [
        {
          props: { variant: 'teaserTitleLink' },
          style: {
            [breakpoints.up('xs')]: {
              textDecoration: 'none',
              ['&:hover']: {
                textDecoration: 'none',
              },
              ['&:after']: {
                content: "''",
                display: 'block',
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                backgroundColor: 'transparent',
                cursor: 'pointer',
              },
            },
          },
        },
        {
          // Footer / Header
          props: { variant: 'categoryLink' },
          style: {
            fontFamily: bodyFont,
            fontWeight: 500,
            fontStyle: 'normal',
            color: colors.common.white,
            display: 'inline-block',
            whiteSpace: 'nowrap',
            padding: '0',
            textDecoration: 'none',
            lineHeight: 1.6,
            '&:hover': {
              backgroundColor: 'transparent',
              textDecoration: 'underline',
            },
            ...mergeDeepAll([
              responsiveProperty({
                cssProperty: 'fontSize',
                unit: 'rem',
                breakpoints: WePTheme.breakpoints.values,
                values: {
                  xs: 16,
                  md: 20,
                },
              }),
            ]),
          },
        },

        // Table of Contents - RichText
        {
          props: { variant: 'linkToc' },
          style: {
            fontFamily: bodyFont,
            fontWeight: 700,
            lineHeight: 1,
            fontSize: '1.125rem',
            color: colors.common.white,
            textDecoration: 'none',
            textDecorationColor: colors.common.white,
            '&:hover': {
              textDecoration: 'underline',
            },
          },
        },

        // Downloads - CollapsibleRichText
        {
          props: { variant: 'linkDownloads' },
          style: {
            fontFamily: bodyFont,
            fontWeight: 400,
            lineHeight: 1,
            fontSize: '1.125rem',
            color: colors.common.black,
            textDecoration: 'none',
            '&:hover': {
              textDecoration: 'underline',
              textDecorationColor: colors.common.black,
              textDecorationThickness: '2px',
            },
          },
        },
      ],
    },
    // The container stops growing at lg (10 of the 12 columns of the design), wider from xxxl
    MuiContainer: {
      styleOverrides: {
        root: ({ theme }: { theme: Theme }) => ({
          [theme.breakpoints.up('md')]: {
            maxWidth: `calc(${theme.breakpoints.values.md}px + ${theme.spacing(6)})`,
          },
          [theme.breakpoints.up('lg')]: {
            maxWidth: `calc(${theme.breakpoints.values.lg}px + ${theme.spacing(6)})`,
          },
          [theme.breakpoints.up('xxxl')]: {
            maxWidth: `calc(${theme.layout.wideContentWidth}px + ${theme.spacing(6)})`,
          },
        }),
      },
    },
    MuiPagination: {
      styleOverrides: {
        ul: {
          flexWrap: 'nowrap',
        },
      },
    },
    // Plain numbers in the mono font, the current page on a light grey.
    // Smaller on phones, so that all the numbers fit in one row.
    MuiPaginationItem: {
      styleOverrides: {
        root: ({ theme }: { theme: Theme }) => ({
          ...(theme.typography.caption as CSSObject),
          minWidth: theme.spacing(4),
          height: theme.spacing(4),
          margin: 0,
          padding: theme.spacing(0, 0.5),
          border: 'none',
          borderRadius: theme.shape.borderRadius,
          color: theme.palette.common.black,
          '&:hover, &.Mui-selected, &.Mui-selected:hover': {
            backgroundColor: theme.palette.action.hover,
          },
          [theme.breakpoints.up('sm')]: {
            minWidth: theme.spacing(5.125),
            height: theme.spacing(5.125),
            margin: theme.spacing(0, 0.3125),
            padding: theme.spacing(0, 0.75),
          },
        }),
      },
    },
    MuiSlider: {
      styleOverrides: {
        root: {
          color: colors.secondary.main,
          height: 4,
          '& .MuiSlider-thumb': {
            width: 20,
            height: 20,
            backgroundColor: colors.common.white,
            border: `2px solid ${colors.common.black}`,
            '&:hover, &.Mui-focusVisible, &.Mui-active': {
              boxShadow: 'none',
            },
          },
          '& .MuiSlider-rail': {
            opacity: 0.5,
            backgroundColor: colors.common.black,
          },
          '& .MuiSlider-track': {
            backgroundColor: colors.common.black,
            opacity: 1,
          },
        },
      },
    },
  },
} as PartialDeep<Theme> | ThemeOptions);

export const teaserNews = createTheme(theme, {
  typography: {
    ...{
      teaserTitle: {
        fontFamily: headingFont,
        backgroundColor: 'transparent',
        margin: 0,
        padding: 0,
        marginBottom: 0,
        textAlign: 'left',
        textTransform: 'none',
        fontWeight: 500,
        lineHeight: 1.3,
        ...mergeDeepAll([
          responsiveProperty({
            cssProperty: 'fontSize',
            unit: 'px',
            breakpoints: WePTheme.breakpoints.values,
            values: {
              xs: 16,
              md: 24,
            },
          }),
        ]),
      },
      teaserMeta: {
        ...designText.textSmallMono,
        backgroundColor: 'transparent',
        margin: 0,
        color: alpha(theme.palette.common.black, 0.3),
        padding: 0,
      },
    },
  },
  components: {
    MuiLink: {
      variants: [
        // keep base variants
        ...(theme.components?.MuiLink?.variants ?? []),
        // add teaser-specific variants
        {
          props: { variant: 'teaserPretitleLink' },
          style: {
            fontFamily: bodyFont,
            display: 'inline',
            textDecoration: 'underline',
            flexGrow: 0,
            padding: 0,
            color: colors.common.black,
            '&:hover': {
              backgroundColor: colors.primary.light,
              color: colors.common.black,
              textDecoration: 'none',
            },
          },
        },
      ],
    },
  },
});

export const teaserServices = createTheme(theme, {
  typography: {
    ...{
      teaserTitle: {
        fontFamily: headingFont,
        backgroundColor: 'transparent',
        margin: 0,
        padding: 0,
        marginBottom: 0,
        textAlign: 'left',
        textTransform: 'none',
        fontWeight: 500,
        lineHeight: 1.3,
        ...mergeDeepAll([
          responsiveProperty({
            cssProperty: 'fontSize',
            unit: 'px',
            breakpoints: WePTheme.breakpoints.values,
            values: {
              xs: 12,
              md: 24,
            },
          }),
        ]),
      },
      teaserPretitle: {
        fontFamily: bodyFont,
        backgroundColor: 'transparent',
        lineHeight: 1.2,
        fontWeight: 400,
        padding: 0,
        borderRadius: 0,
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'flex-start',
      },
      teaserLead: {
        fontFamily: bodyFont,
        lineHeight: 1.5,
        fontWeight: 300,
        padding: 0,
        margin: 0,
        marginBottom: 0,
        backgroundColor: 'transparent',
        color: colors.common.black,
        ...mergeDeepAll([
          responsiveProperty({
            cssProperty: 'fontSize',
            unit: 'px',
            breakpoints: WePTheme.breakpoints.values,
            values: {
              xs: 12,
              md: 18,
            },
          }),
        ]),
      },
    },
  },
  components: {
    MuiLink: {
      variants: [
        // keep base variants
        ...(theme.components?.MuiLink?.variants ?? []),
        // add teaser-specific variants
        {
          props: { variant: 'teaserPretitleLink' },
          style: {
            fontFamily: bodyFont,
            display: 'inline-block',
            textDecoration: 'none',
            flexGrow: 0,
            borderRadius: '3px',
            marginTop: '1rem',
            padding: '0.5rem 1.25rem',
            border: `1px solid ${colors.common.black}`,
            color: colors.common.black,
            '&:hover': {
              fontWeight: 500,
              boxShadow: '0px 4px 10px rgba(0, 0, 0, 0.4)',
              textDecoration: 'none',
            },
          },
        },
      ],
    },
  },
});

export { theme as default };
