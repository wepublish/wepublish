import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

import { EenewsBlockRenderer } from './components/block-renderer/eenews-block-renderer';
import { EeNewsBlockType } from './components/block-styles/eenews-block-styles';
import { EenewsBreakBlock } from './components/blocks/eenews-break-block';
import { EenewsTeaserGrid } from './components/blocks/eenews-teaser-grid';
import { EenewsArticle } from './components/eenews-article';
import { EenewsAuthor } from './components/eenews-author';
import { EenewsAuthorListItem } from './components/eenews-author-list-item';
import { EenewsBuilderPagination } from './components/eenews-builder-pagination';
import { EenewsContentWrapper } from './components/eenews-content-wrapper';
import { EenewsFooter } from './components/eenews-footer';
import { EenewsGlobalStyles } from './components/eenews-global-styles';
import { EenewsInvoiceListItem } from './components/eenews-invoice-list-item';
import { EeNewsMemberPlanPicker } from './components/eenews-memberplan-picker';
import { EeNewsMemberPlanItem } from './components/eenews-memberplan-picker-item';
import { EenewsNavbar } from './components/eenews-navbar';
import { EenewsSubscriptionListItem } from './components/eenews-subscription-list-item';
import { EenewsTagPage } from './components/eenews-tag-page';
import { EenewsTeaser } from './components/teasers/eenews-teaser';
import { AdsProvider } from './context/ads-context';
import deOverridden from './locales/deOverridden.json';
import theme from './theme';

const dateFormatter = (
  date: Date,
  includeTime = true,
  timeZone = SITE_TIME_ZONE
) => {
  const day = date.toLocaleDateString('de-CH', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone,
  });

  return includeTime ?
      `${day} um ${date.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit', timeZone })}`
    : day;
};

/**
 * The tenant config without `elements.Link`.
 *
 * `eenews-tenant.tsx` binds `NextWepublishLink`, which imports `next/link` and so
 * cannot be bundled by a non-Next app. The TanStack app supplies its own
 * router-aware `Link`; everything else is identical.
 */
export const eenewsConfig: WebsiteTenantConfig = {
  id: 'eenews',
  name: 'ee-news',
  createTheme: () => theme,
  builder: {
    Navbar: EenewsNavbar,
    Footer: EenewsFooter,
    Article: EenewsArticle,
    Tag: EenewsTagPage,
    Author: EenewsAuthor,
    AuthorListItem: EenewsAuthorListItem,
    MemberPlanItem: EeNewsMemberPlanItem,
    MemberPlanPicker: EeNewsMemberPlanPicker,
    SubscriptionListItem: EenewsSubscriptionListItem,
    InvoiceListItem: EenewsInvoiceListItem,
    ContentWrapper: EenewsContentWrapper,
    blocks: {
      Renderer: EenewsBlockRenderer,
      Teaser: EenewsTeaser,
      TeaserGrid: EenewsTeaserGrid,
      Break: EenewsBreakBlock,
    },
    elements: {
      Pagination: EenewsBuilderPagination,
    },
    date: { format: dateFormatter },
    meta: { siteTitle: 'ee-news.ch' },
  },
  blockStyles: Object.values(EeNewsBlockType),
  translations: {
    lng: 'de',
    overrides: { de: deOverridden },
  },
  dateLocale: de,
  GlobalStyles: EenewsGlobalStyles,
  Wrapper: AdsProvider,
};
