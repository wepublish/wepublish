import { createTheme } from '@mui/material';
import { minimalTheme } from '@wepublish/ui';
import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';
import { mergeDeepRight } from 'ramda';

import { GanzGrazBlockStyles } from './components/block-styles/ganzgraz-block-styles';
import { GanzGrazAuthor } from './components/ganzgraz-author';
import { GanzgrazBreakBlock } from './components/ganzgraz-break-block';
import { GanzGrazContentWrapper } from './components/ganzgraz-content-wrapper';
import { GanzGrazEvent } from './components/ganzgraz-event';
import { GanzGrazEventListItem } from './components/ganzgraz-event-list-item';
import { GanzGrazPaymentAmountPicker } from './components/ganzgraz-payment-amount-picker';
import { GanzGrazTransactionFee } from './components/ganzgraz-transaction-fee';
import { GanzGrazTeaserSlots } from './components/teaser-layouts/ganzgraz-base-teaser-slots';
import { GanzGrazBaseTeaser } from './components/teasers/ganzgraz-base-teaser';
import deOverriden from './locales/deOverriden.json';
import ganzgrazTheme from './theme';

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
 * `ganzgraz-tenant.tsx` binds `NextWepublishLink`, which imports `next/link` and so
 * cannot be bundled by a non-Next app. The TanStack app supplies its own
 * router-aware `Link`; everything else is identical.
 */
export const ganzgrazConfig: WebsiteTenantConfig = {
  id: 'ganzgraz',
  name: 'ganzgraz',
  createTheme: settingsTheme =>
    createTheme(
      minimalTheme,
      mergeDeepRight(ganzgrazTheme, (settingsTheme ?? {}) as object)
    ),
  builder: {
    Author: GanzGrazAuthor,
    PaymentAmountPicker: GanzGrazPaymentAmountPicker,
    TransactionFee: GanzGrazTransactionFee,
    EventListItem: GanzGrazEventListItem,
    Event: GanzGrazEvent,
    ContentWrapper: GanzGrazContentWrapper,
    blocks: {
      TeaserSlots: GanzGrazTeaserSlots,
      BaseTeaser: GanzGrazBaseTeaser,
      Break: GanzgrazBreakBlock,
    },
    date: { format: dateFormatter },
    meta: { siteTitle: 'Der Graz-Newsletter von ganzgraz', locale: 'de-AT' },
  },
  blockStyles: Object.values(GanzGrazBlockStyles),
  translations: {
    lng: 'de',
    overrides: { de: deOverriden },
  },
  dateLocale: de,
};
