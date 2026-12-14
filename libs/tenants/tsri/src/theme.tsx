import { createTheme } from '@mui/material';
import { ThemeOptions } from '@mui/material/styles';
import { responsiveProperty, theme as WePTheme } from '@wepublish/ui';
import { Hanken_Grotesk } from 'next/font/google';
import { mergeDeepRight, reduce } from 'ramda';

const mergeDeepAll = reduce(mergeDeepRight, {});

const hankenGrotesk = Hanken_Grotesk({
  weight: ['100', '300', '400', '500', '600', '700'],
  style: ['italic', 'normal'],
  subsets: ['latin'],
  display: 'swap',
  preload: true,
});

const colors = {
  primary: {
    main: '#0c9eed', // TSRI Blue
    light: '#f5ff64', // TSRI Yellow
    dark: '#aeb3be', // TSRI Grey
    contrastText: '#fffff',
  },
  common: {
    black: '#000000',
    white: '#ffffff',
  },
};

const {
  palette: { augmentColor },
  breakpoints,
} = WePTheme;

const theme = createTheme(WePTheme, {
  palette: {
    common: {
      black: colors.common.black,
      white: colors.common.white,
    },
    primary: augmentColor({
      color: {
        main: colors.primary.main, // TSRI Blue
        light: colors.primary.light, // TSRI Yellow
        dark: colors.primary.dark, // TSRI Grey
        contrastText: colors.primary.contrastText,
      },
    }),
  },
  typography: {
    h1: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h2: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h3: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h4: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h5: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    h6: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    body1: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      ...mergeDeepAll([
        responsiveProperty({
          cssProperty: 'fontSize',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 18,
            md: 20,
          },
        }),
        responsiveProperty({
          cssProperty: 'lineHeight',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 24,
            md: 28,
          },
        }),
      ]),
    },
    body2: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    button: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    caption: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    overline: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    subtitle1: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      fontWeight: 700,
      ...mergeDeepAll([
        responsiveProperty({
          cssProperty: 'fontSize',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 18,
            md: 20,
          },
        }),
        responsiveProperty({
          cssProperty: 'lineHeight',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 26,
            md: 28,
          },
        }),
      ]),
    },
    subtitle2: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    // Article
    articleAuthors: {
      lineHeight: 1.7,
    },
    // Teaser
    teaserTitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        backgroundColor: colors.common.white,
        margin: 0,
        fontSize: 'calc(var(--tw, 100cqw) * 0.045)',
        lineHeight: '1.05',
        fontWeight: 700,
        padding:
          'calc(var(--tw, 100cqw) * 0.015) calc(var(--tw, 100cqw) * 0.015) calc(var(--tw, 100cqw) * 0.022)',
      },
    },
    teaserTitleLink: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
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
    teaserPretitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        color: colors.common.white,
        backgroundColor: colors.common.black,
        fontSize: 'calc(var(--tw, 100cqw) * 0.0253125)',
        lineHeight: 'calc(var(--tw, 100cqw) * 0.0253125)',
        fontWeight: 700,
        padding:
          'calc(var(--tw, 100cqw) * 0.005) calc(var(--tw, 100cqw) * 0.015)',
      },
    },
    teaserLead: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      display: 'none',
    },
    teaserMeta: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        backgroundColor: colors.common.white,
        margin: 0,
        fontSize: 'calc(var(--tw, 100cqw) * 0.0225)',
        lineHeight: 'calc(var(--tw, 100cqw) * 0.039375)',
        fontWeight: 700,
        padding: '0 calc(var(--tw, 100cqw) * 0.015)',
      },
    },
    // Header

    // Footer / Header
    categoryLinkTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      color: colors.common.white,
      display: 'inline-block',
      whiteSpace: 'nowrap',
      margin: 0,
      padding: '0 0.3cqw',
      fontWeight: 700,
      fontSize: '4.5cqw',
      lineHeight: '6cqw',
      [breakpoints.up('md')]: {
        fontSize: 'min(1.25cqw, 1.4rem)',
        lineHeight: 'min(1.8cqw, 1.5rem)',
      },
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
    // Footer
    footerSupportHeading: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      color: colors.primary.main,
      fontWeight: 700,
      fontSize: '1rem',
      lineHeight: '1rem',
      margin: '0 auto',
      padding: '0',
    },
    footerSupportText: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      margin: '0 auto 0.5rem auto',
      fontWeight: 400,
      lineHeight: '1rem',
      color: colors.common.white,
      fontSize: '0.8rem',
    },
    footerSupportImprint: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      fontSize: '0.65rem',
      lineHeight: '0.8rem',
      paddingTop: '2rem',
      margin: '0 auto',
      color: colors.common.white,
    },
    // Banner
    bannerTitle: {
      ...WePTheme.typography.h3,
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    bannerText: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    bannerCta: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    allVariants: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
  },
  components: {
    MuiButton: {
      variants: [
        {
          props: { variant: 'contained', size: 'large' },
          style: {
            padding: `${WePTheme.spacing(1.5)} ${WePTheme.spacing(3)}`,
            fontSize: '1.1em',
          },
        },
      ],
      styleOverrides: {
        '&:hover': {
          backgroundColor: colors.primary.light,
        },
      },
    },
    MuiTypography: {
      defaultProps: {
        variantMapping: {
          // Footer / Header
          categoryLinkList: 'ul',
          categoryLinkItem: 'li',
          categoryLinkTitle: 'h6',
          // Footer
          footerSupportHeading: 'h6',
          footerSupportText: 'p',
          footerSupportImprint: 'p',
          // author-list-item
          authorListItemName: 'h6',
          authorListItemJobTitle: 'p',
        },
      },
    },
    MuiLink: {
      variants: [
        // Header --> Navbar --> NavbarTabs
        {
          props: { variant: 'navbarTab' },
          style: {
            fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(
              ','
            ),
            backgroundColor: colors.common.black,
            color: colors.common.white,
            fontSize: `calc(var(--sizing-factor) * 1.2cqw)`,
            lineHeight: `calc(var(--sizing-factor) * 1.2cqw)`,
            textAlign: 'left',
            border: 0,
            outline: 0,
            userSelect: 'none',
            cursor: 'pointer',
            fontWeight: 700,
            borderTopLeftRadius: '2cqw',
            borderTopRightRadius: '2cqw',
            boxSizing: 'border-box',
            gridColumn: '2 / 3',
            display: 'flex',
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'flex-start',
            textDecoration: 'none',
            height: '7.2cqw',
            padding: `calc(var(--sizing-factor) * 0.75cqw)
              calc(var(--sizing-factor) * 1cqw)`,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            '&:hover': {
              backgroundColor: colors.primary.light,
              color: colors.common.black,
            },
            [breakpoints.up('md')]: {
              borderTopLeftRadius: '1cqw',
              borderTopRightRadius: '1cqw',
              height: 'auto',
            },
          },
        },
        {
          // Footer / Header
          props: { variant: 'categoryLink' },
          style: {
            fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(
              ','
            ),
            color: colors.common.black,
            display: 'inline-block',
            whiteSpace: 'nowrap',
            padding: '0 0.3cqw',
            textDecoration: 'none',
            fontWeight: 700,
            fontSize: '4.5cqw',
            lineHeight: '6.5cqw',
            '&:hover': {
              backgroundColor: colors.primary.light,
              textDecoration: 'none',
            },
            [breakpoints.up('md')]: {
              fontSize: 'min(1.25cqw, 1.4rem)',
              lineHeight: 'min(1.8cqw, 1.5rem)',
            },
            [breakpoints.up('xl')]: {
              fontSize: '1.4rem',
              lineHeight: '2rem',
            },
          },
        },
      ],
    },
    MuiContainer: {
      styleOverrides: {
        root: ({ theme }: { theme: any }) => ({
          [theme.breakpoints.up('lg')]: {
            maxWidth: '1123px',
          },
          [theme.breakpoints.up('xl')]: {
            maxWidth: '1123px',
          },
          [theme.breakpoints.up('xxl')]: {
            maxWidth: '1123px',
          },
        }),
      },
    },
    MuiToolbar: {
      variants: [
        {
          props: { variant: 'navbarInnerWrapper' },
          style: {
            minHeight: 'unset',
            aspectRatio: 'var(--changing-aspect-ratio)',
            margin: '0 auto',
            width: '100%',
            backgroundColor: colors.common.white,
            maxWidth: 1333,
            container: 'toolbar/inline-size',
            position: 'static',
            boxSizing: 'border-box',
            display: 'grid',
            gridTemplateColumns: '1fr auto min-content',
            gridTemplateRows: 'repeat(2, auto)',
            transition:
              'background-color 100ms ease-out 200ms, aspect-ratio 300ms ease-out',
            [breakpoints.up('md')]: {
              gridTemplateRows: 'unset',
            },
          },
        },
      ],
      // set the navbar to be the same width as MuiContainer
      styleOverrides: {
        root: ({ theme }: { theme: any }) => ({
          ['&&']: {
            // since Appbar sets max width for Toolbar with specifity of 2...
            // ...we have to increase the specifity to override
            [theme.breakpoints.up('lg')]: {
              maxWidth: '1123px',
            },
            [theme.breakpoints.up('xl')]: {
              maxWidth: '1123px',
            },
            [theme.breakpoints.up('xxl')]: {
              maxWidth: '1123px',
            },
          },
        }),
      },
    },
  },
} as unknown as ThemeOptions);

export const teaserTopicMetaTheme = createTheme(theme, {
  typography: {
    teaserTitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        padding: 0,
        margin: '0 0 calc(var(--sizing-factor) * 1cqw) 0',
        fontSize: 'calc(var(--sizing-factor) * 1.67cqw)',
        lineHeight: 'calc(var(--sizing-factor) * 1.8cqw)',
        fontWeight: 700,
        color: colors.common.black,
        backgroundColor: 'transparent',
      },
    },
    teaserPretitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        fontSize: 'calc(var(--sizing-factor) * 1.1cqw)',
        fontWeight: 700,
        lineHeight: 'calc(var(--sizing-factor) * 1.2cqw)',
        textAlign: 'right',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'flex-end',
        backgroundColor: 'transparent',
        color: colors.common.black,
        justifySelf: 'end',
        paddingRight: 0,
      },
    },
    teaserLead: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        display: 'block',
        fontSize: 'calc(var(--sizing-factor) * 1.3cqw)',
        lineHeight: 'calc(var(--sizing-factor) * 1.4cqw)',
        fontWeight: 400,
        padding: 0,
        backgroundColor: 'transparent',
        color: colors.common.black,
      },
      [breakpoints.up('md')]: {
        margin: 0,
      },
    },
  },
  components: {
    MuiLink: {
      variants: [
        {
          props: { variant: 'teaserPretitleLink' },
          style: {
            fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(
              ','
            ),
            display: 'inline',
            textDecoration: 'underline',
            flexGrow: 0,
            padding:
              'calc(var(--sizing-factor) * 0.3cqw) calc(var(--sizing-factor) * 0.5cqw)',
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

export const teaserMoreAboutTheme = createTheme(teaserTopicMetaTheme, {
  typography: {
    teaserPretitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        fontSize: '4cqw',
        fontWeight: 700,
        lineHeight: '5cqw',
      },
      [breakpoints.up('md')]: {
        fontSize: '1.1cqw',
        lineHeight: '1.2cqw',
      },
    },
  },
});

export const teaserHeroTheme = createTheme(theme, {
  typography: {
    teaserTitle: {
      [breakpoints.down('md')]: {
        marginRight: 'calc(var(--tw, 100cqw) * 0.02)',
      },
    },
    teaserPretitle: {
      [breakpoints.down('md')]: {
        marginRight: 'calc(var(--tw, 100cqw) * 0.02)',
      },
    },
    teaserMeta: {
      [breakpoints.down('md')]: {
        marginRight: 'calc(var(--tw, 100cqw) * 0.02)',
      },
    },
  },
});

export const sidebarDailyBriefingTheme = createTheme(theme, {
  typography: {
    dailyBriefingLinkList: {
      listStyle: 'none',
      margin: 0,
      padding: 0,
      display: 'grid',
      gridAutoRows: 'min-content',
      fontSize: 'calc(var(--sizing-factor) * 1.3cqw)',
      lineHeight: 'calc(var(--sizing-factor) * 1.49cqw)',
      fontWeight: 700,
    },
    dailyBriefingLinkItem: {
      color: colors.common.black,
      margin: '0 0 calc(var(--sizing-factor) * 0.2cqw) 0',
    },
  },
  components: {
    MuiLink: {
      variants: [
        {
          props: { variant: 'dailyBriefingLink' },
          style: {
            fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(
              ','
            ),
            color: colors.common.black,
            textDecoration: 'none',
            padding: 'calc(var(--sizing-factor) * 0.5cqw)',
            display: 'block',
            backgroundColor: colors.common.white,
            ['&:hover']: {
              backgroundColor: colors.primary.light,
              color: colors.common.black,
            },
          },
        },
      ],
    },
    MuiTypography: {
      defaultProps: {
        variantMapping: {
          dailyBriefingLinkList: 'ul',
          dailyBriefingLinkItem: 'li',
        },
      },
    },
  },
});

export const sidebarEventsTheme = createTheme(theme, {
  typography: {
    teaserTitle: {
      [breakpoints.up('xs')]: {
        color: colors.common.black,
        fontSize: 'calc(var(--sizing-factor) * 1.3cqw)',
        lineHeight: 'calc(var(--sizing-factor) * 1.49cqw)',
        fontWeight: 700,
        padding: 0,
        margin: 0,
      },
    },
    teaserTitleLink: {
      [breakpoints.up('xs')]: {
        color: colors.common.black,
        textDecoration: 'none',
        padding: '0.5cqw',
        display: 'block',
        backgroundColor: colors.common.white,
        ['&:hover']: {
          backgroundColor: colors.primary.main,
          color: colors.common.white,
        },
      },
    },
  },
});

export const sidebarShopProductsTheme = createTheme(theme, {
  typography: {
    teaserTitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        color: 'inherit',
        fontSize: 'calc(var(--sizing-factor) * 1.3cqw)',
        lineHeight: 'calc(var(--sizing-factor) * 1.49cqw)',
        fontWeight: 700,
        padding:
          'calc(var(--sizing-factor) * 0.9cqw) 0 calc(var(--sizing-factor) * 0.2cqw) 0',
        margin: 0,
        backgroundColor: 'transparent',
      },
    },
    teaserTitleLink: {
      [breakpoints.up('xs')]: {},
    },
    teaserLead: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        color: 'inherit',
        display: 'block',
        fontSize: 'calc(var(--sizing-factor) * 1.2cqw)',
        lineHeight: 'calc(var(--sizing-factor) * 1.5cqw)',
        fontWeight: 400,
        padding: 0,
      },
    },
  },
});

export const teaserTwoRowTheme = createTheme(theme, {
  typography: {
    teaserTitle: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        padding: '1.8cqw 2cqw',
        gridRow: '2 / 3',
        fontSize: '4.5cqw',
        lineHeight: '4.5cqw',
        wordWrap: 'nowrap',
        textWrap: 'wrap',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      },
      [breakpoints.up('md')]: {
        padding: '1.8cqw 1cqw',
        fontSize: '2.6cqw',
        lineHeight: '3cqw',
      },
    },
    teaserPretitle: {
      [breakpoints.up('xs')]: {
        display: 'inline-block',
        fontWeight: 700,
        padding: '1.2cqw 2cqw',
        fontSize: '2.6cqw',
      },
      [breakpoints.up('md')]: {
        padding: '0.7cqw 1cqw',
        fontSize: '1.3cqw',
        lineHeight: '1.3cqw',
      },
    },
    teaserLead: {
      [breakpoints.up('xs')]: {
        display: 'block',
        padding: '0.6cqw 2cqw 3cqw 2cqw',
        margin: 0,
        gridRow: '3 / 4',
        backgroundColor: colors.common.white,
        height: '100%',
        fontSize: '3.5cqw',
        lineHeight: '4cqw',
        fontWeight: 700,
      },
      [breakpoints.up('md')]: {
        padding: '0.6cqw 1cqw 3cqw 1cqw',
        fontSize: '1.67cqw',
        lineHeight: '1.6cqw',
      },
    },
    teaserMeta: {
      [breakpoints.up('xs')]: {
        fontSize: '2.6cqw',
        lineHeight: '2.6cqw',
        fontWeight: 700,
        padding: '1.2cqw 2cqw',
        gridRow: '4 / 5',
      },
      [breakpoints.up('md')]: {
        fontSize: '1.05cqw',
        lineHeight: '1.2cqw',
        padding: '0.4cqw 1cqw',
      },
    },
  },
});

export const noImageAltColor = createTheme(theme, {
  typography: {
    teaserTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserPretitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserLead: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserMeta: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
  },
});

export const sidebarTsriLoveTheme = createTheme(theme, {
  typography: {
    teaserTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      [breakpoints.up('xs')]: {
        color: colors.common.black,
        fontSize: 'calc(var(--sizing-factor) * 1.3cqw)',
        lineHeight: 'calc(var(--sizing-factor) * 1.49cqw)',
        fontWeight: 700,
        padding: 0,
        margin: 0,
      },
    },
    teaserTitleLink: {
      [breakpoints.up('xs')]: {
        fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
        color: 'inherit',
        textDecoration: 'none',
        padding: 'calc(var(--sizing-factor) * 0.5cqw)',
        display: 'block',
        backgroundColor: 'transparent',
        ['&:hover']: {
          backgroundColor: colors.primary.light,
          color: colors.common.black,
        },
      },
    },
  },
});

export const teaserTwoColAuthor = createTheme(theme, {
  typography: {
    teaserTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserPretitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserLead: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserMeta: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
  },
});

export const teaserTwoRowAuthor = createTheme(theme, {
  typography: {
    teaserTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserPretitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserLead: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserMeta: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
  },
});

export const teaserTwoRow = createTheme(theme, {
  typography: {
    teaserTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserPretitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserLead: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
    teaserMeta: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
    },
  },
});

export const authorListItemTheme = createTheme(theme, {
  typography: {
    authorListItemName: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      display: 'inline-block',
      padding: '0.1rem 0.5rem',
      fontWeight: 700,
      textDecoration: 'underline',
      ...mergeDeepAll([
        responsiveProperty({
          cssProperty: 'fontSize',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 12,
            md: 14,
          },
        }),
        responsiveProperty({
          cssProperty: 'lineHeight',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 14,
            md: 16,
          },
        }),
      ]),
    },
    authorListItemJobTitle: {
      fontFamily: [hankenGrotesk.style.fontFamily, 'sans-serif'].join(','),
      fontWeight: 700,
      ...mergeDeepAll([
        responsiveProperty({
          cssProperty: 'fontSize',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 12,
            md: 14,
          },
        }),
        responsiveProperty({
          cssProperty: 'lineHeight',
          unit: 'px',
          breakpoints: WePTheme.breakpoints.values,
          values: {
            xs: 14,
            md: 16,
          },
        }),
      ]),
    },
  },
});

export { theme as default };
