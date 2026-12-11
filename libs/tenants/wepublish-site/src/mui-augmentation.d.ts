import {
  Breakpoint,
  PaletteColor,
  PaletteColorOptions,
} from '@mui/material/styles';
import { CSSProperties } from 'react';

/** theme.spacing factors per breakpoint, mobile first */
export type ResponsiveSpacing = Partial<Record<Breakpoint, number>>;

/** The layout of the Figma design (file "Website") */
export interface LayoutTokens {
  /** Columns as a fraction of the 10 content columns (1273px in the design) */
  columns: { intro: number; quote: number; text: number };
  space: {
    pageTop: ResponsiveSpacing;
    pageBottom: ResponsiveSpacing;
    pageGap: ResponsiveSpacing;
    section: ResponsiveSpacing;
    block: ResponsiveSpacing;
    homeBlock: ResponsiveSpacing;
    heroLinks: ResponsiveSpacing;
  };
  /** px */
  radius: { card: number; pill: number };
  /** px */
  borderWidth: { thin: number; thick: number };
  /** px, the width of the 10 content columns from xxxl (lg below) */
  wideContentWidth: number;
}

declare module '@mui/material/styles' {
  interface BreakpointOverrides {
    xxl: true;
    xxxl: true;
  }

  interface Palette {
    rose: PaletteColor;
    blue: PaletteColor;
    meta: PaletteColor;
  }

  interface PaletteOptions {
    rose?: PaletteColorOptions;
    blue?: PaletteColorOptions;
    meta?: PaletteColorOptions;
  }

  interface TypeAction {
    hoverOnDark: string;
    activeOnDark: string;
  }

  interface Theme {
    layout: LayoutTokens;
  }

  interface ThemeOptions {
    layout?: LayoutTokens;
  }

  interface TypographyVariants {
    // Article
    articleAuthors: CSSProperties;
    // Teaser
    teaserTitle: CSSProperties;
    teaserTitleLink: CSSProperties;
    teaserPretitleLink: CSSProperties;
    teaserPretitle: CSSProperties;
    teaserLead: CSSProperties;
    teaserMeta: CSSProperties;

    // Teaser Slots

    teaserSlotsTitle: CSSProperties;

    // Footer / Header
    categoryLinkTitle: CSSProperties;
    categoryLinkList: CSSProperties;
    categoryLinkItem: CSSProperties;

    categoryAddress: CSSProperties;
    categoryAddressText: CSSProperties;

    // Network news
    captionSmall: CSSProperties;

    // Banner
    bannerTitle: CSSProperties;
    bannerText: CSSProperties;
    bannerCta: CSSProperties;
    // Link -- MuiLink.variant is based on Typography variants
    categoryLink: CSSProperties;
    navbarTab: CSSProperties;

    // Table of Contents - RichText
    tocHeading: CSSProperties;
    tocDetails: CSSProperties;
    ulToc: CSSProperties;
    liToc: CSSProperties;
    linkToc: CSSProperties;
    ulDownloads: CSSProperties;
    liDownloads: CSSProperties;
    linkDownloads: CSSProperties;
  }

  // Optional
  interface TypographyVariantsOptions {
    articleAuthors?: CSSProperties;
    teaserTitle?: CSSProperties;
    teaserTitleLink?: CSSProperties;
    teaserPretitleLink?: CSSProperties;
    teaserPretitle?: CSSProperties;
    teaserLead?: CSSProperties;
    teaserMeta?: CSSProperties;
    teaserSlotsTitle?: CSSProperties;
    categoryLinkTitle?: CSSProperties;
    categoryLinkList?: CSSProperties;
    categoryLinkItem?: CSSProperties;
    categoryAddress?: CSSProperties;
    categoryAddressText?: CSSProperties;
    captionSmall?: CSSProperties;
    bannerTitle?: CSSProperties;
    bannerText?: CSSProperties;
    bannerCta?: CSSProperties;
    categoryLink?: CSSProperties;
    tocHeading?: CSSProperties;
    tocDetails?: CSSProperties;
    ulToc?: CSSProperties;
    liToc?: CSSProperties;
    linkToc?: CSSProperties;
    ulDownloads?: CSSProperties;
    liDownloads?: CSSProperties;
    linkDownloads?: CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    articleAuthors: true;
    teaserTitle: true;
    teaserTitleLink: true;
    teaserPretitle: true;
    teaserPretitleLink: true;
    teaserLead: true;
    teaserMeta: true;
    teaserSlotsTitle: true;
    categoryLinkTitle: true;
    categoryLinkList: true;
    categoryLinkItem: true;
    categoryAddress: true;
    categoryAddressText: true;
    captionSmall: true;
    bannerTitle: true;
    bannerText: true;
    bannerCta: true;
    categoryLink: true;
    navbarTab: true;
    tocHeading: true;
    tocDetails: true;
    ulToc: true;
    liToc: true;
    linkToc: true;
    ulDownloads: true;
    liDownloads: true;
    linkDownloads: true;
  }
}

declare module '@mui/material/Link' {
  interface LinkPropsVariantOverrides {
    categoryLink: true;
    teaserTitleLink: true;
    teaserPretitleLink: true;
    linkToc: true;
    linkDownloads: true;
  }
}

declare module '@mui/material/Button' {
  interface ButtonPropsVariantOverrides {
    primary: true;
    secondary: true;
    tertiary: true;
    /** The call to action of the navbar: primary, tertiary from lg */
    cta: true;
  }
}
