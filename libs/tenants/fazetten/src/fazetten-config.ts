import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

import { FazettenBlockStyles } from './components/block-styles/fazetten-block-styles';
import { FazettenArticle } from './components/fazetten-article';
import { FazettenTitleBlock } from './components/fazetten-title-block';
import { FazettenBaseTeaserSlots } from './components/teaser-layouts/fazetten-base-teaser-slots';
import { FazettenAlternatingTeaser } from './components/teasers/fazetten-alternating-teaser';
import { FazettenBaseTeaser } from './components/teasers/fazetten-base-teaser';
import deOverriden from './locales/deOverriden.json';
import theme, { FazettenGlobalStyles } from './theme';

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
 * `fazetten-tenant.tsx` binds `NextWepublishLink`, which imports `next/link`
 * and so cannot be bundled by a non-Next app. The TanStack app supplies
 * `WepublishLink` instead; everything else is identical, and the two files
 * stay side by side until the Next app is gone.
 */
export const fazettenConfig: WebsiteTenantConfig = {
  id: 'fazetten',
  name: 'Fazetten',
  createTheme: () => theme,
  builder: {
    blocks: {
      Title: FazettenTitleBlock,
      TeaserSlots: FazettenBaseTeaserSlots,
      BaseTeaser: FazettenBaseTeaser,
    },
    blockStyles: { AlternatingTeaser: FazettenAlternatingTeaser },
    date: { format: dateFormatter },
    Article: FazettenArticle,
    meta: { siteTitle: 'Fazetten' },
  },
  blockStyles: Object.values(FazettenBlockStyles),
  translations: {
    lng: 'de',
    overrides: { de: deOverriden },
  },
  dateLocale: de,
  GlobalStyles: FazettenGlobalStyles,
};
