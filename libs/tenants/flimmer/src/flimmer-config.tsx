import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

import { FlimmerBreakBlock } from './components/flimmer-break-block';
import { FlimmerNavbar } from './components/flimmer-navbar';
import { FlimmerPaymentAmountPicker } from './components/flimmer-payment-amount-picker';
import { FlimmerRichText } from './components/flimmer-richtext';
import { FlimmerTeaser } from './components/flimmer-teaser';
import { FlimmerTitle } from './components/flimmer-title';
import deOverriden from './locales/deOverriden.json';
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
 * `flimmer-tenant.tsx` binds `NextWepublishLink`, which imports `next/link` and so
 * cannot be bundled by a non-Next app. The TanStack app supplies its own
 * router-aware `Link`; everything else is identical.
 */
export const flimmerConfig: WebsiteTenantConfig = {
  id: 'flimmer',
  name: 'Flimmer',
  createTheme: () => theme,
  builder: {
    Navbar: FlimmerNavbar,
    PaymentAmountPicker: FlimmerPaymentAmountPicker,
    blocks: {
      BaseTeaser: FlimmerTeaser,
      Break: FlimmerBreakBlock,
      RichText: FlimmerRichText,
      Title: FlimmerTitle,
    },
    date: { format: dateFormatter },
    meta: { siteTitle: 'Flimmer' },
  },
  translations: {
    lng: 'de',
    overrides: { de: deOverriden },
  },
  dateLocale: de,
};
