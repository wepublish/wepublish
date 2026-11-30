import { createTheme } from '@mui/material';
import { minimalTheme } from '@wepublish/ui';
import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';
import { mergeDeepRight } from 'ramda';

import { MunotgloeggliCrowdfundingBlock } from './components/website-builder-overwrites/blocks/crowdfunding';
import { MunotgloeggliBaseTeaser } from './components/website-builder-overwrites/blocks/teaser';
import deOverriden from './locales/deOverriden.json';
import fontTheme, { MunotgloeggliGlobalStyles } from './theme';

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
 * `munotgloeggli-tenant.tsx` binds `NextWepublishLink`, which imports `next/link` and so
 * cannot be bundled by a non-Next app. The TanStack app supplies its own
 * router-aware `Link`; everything else is identical.
 */
export const munotgloeggliConfig: WebsiteTenantConfig = {
  id: 'munotgloeggli',
  name: 'Munotglöggli',
  GlobalStyles: MunotgloeggliGlobalStyles,
  createTheme: settingsTheme =>
    createTheme(
      minimalTheme,
      mergeDeepRight(fontTheme, (settingsTheme ?? {}) as object)
    ),
  builder: {
    date: { format: dateFormatter },
    meta: { siteTitle: 'Munotglöggli' },
    blocks: {
      BaseTeaser: MunotgloeggliBaseTeaser,
      Crowdfunding: MunotgloeggliCrowdfundingBlock,
    },
  },
  translations: {
    lng: 'de',
    overrides: { de: deOverriden },
  },
  dateLocale: de,
};
