import { WebsiteTenantConfig } from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

import { WepBlockStyles } from './components/block-styles/wep-block-styles';
import { WepBreakBlock } from './components/break-blocks/wep-break-block';
import { WepEvent } from './components/event/wep-event';
import { WepBaseTeaserSlots } from './components/teaser-layouts/wep-base-teaser-slots';
import { WepBaseTeaser } from './components/teasers/wep-base-teaser';
import { WepArticle } from './components/wep-article';
import { WepBlockRenderer, WepBlocks } from './components/wep-block-renderer';
import { WepContentWrapper } from './components/wep-content-wrapper';
import { WepFooter } from './components/wep-footer';
import { WepLink } from './components/wep-link';
import { WepNavbar } from './components/wep-navbar';
import { WepPage } from './components/wep-page';
import { WepQuoteBlock } from './components/wep-quote-block';
import { WepRichTextBlock } from './components/wep-rich-text-block';
import { WepTenantGlobalStyles } from './components/wep-tenant-global-styles';
import { WepTitleBlock } from './components/wep-title-block';
import { formatDate, formatDateRange } from './date-format';
import deOverriden from './locales/deOverriden.json';
import enOverriden from './locales/enOverriden.json';
import frOverriden from './locales/frOverriden.json';
import theme from './theme';

export const wepublishSiteTenant: WebsiteTenantConfig = {
  id: 'wepublish-site',
  name: 'We.Publish Website',
  createTheme: () => theme,
  builder: {
    Footer: WepFooter,
    Navbar: WepNavbar,
    ContentWrapper: WepContentWrapper,
    Article: WepArticle,
    Event: WepEvent,
    Page: WepPage,
    blocks: {
      Blocks: WepBlocks,
      Renderer: WepBlockRenderer,
      BaseTeaser: WepBaseTeaser,
      TeaserSlots: WepBaseTeaserSlots,
      Quote: WepQuoteBlock,
      Break: WepBreakBlock,
      Title: WepTitleBlock,
      RichText: WepRichTextBlock,
    },
    elements: { Link: WepLink },
    date: { format: formatDate, formatRange: formatDateRange },
    meta: { siteTitle: 'We.Publish' },
  },
  blockStyles: Object.values(WepBlockStyles),
  translations: {
    lng: 'de',
    overrides: { de: deOverriden, fr: frOverriden, en: enOverriden },
  },
  dateLocale: de,
  GlobalStyles: WepTenantGlobalStyles,
};
