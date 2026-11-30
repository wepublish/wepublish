import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

import { CulturBreakBlock } from './components/cultur-break';
import { CulturNavbar } from './components/cultur-navbar';
import { CulturTeaser } from './components/cultur-teaser';
import { Footer } from './components/footer';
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
 * `cultur-tenant.tsx` binds `NextWepublishLink`, which imports `next/link` and so
 * cannot be bundled by a non-Next app. The TanStack app supplies its own
 * router-aware `Link`; everything else is identical.
 */
export const culturConfig: WebsiteTenantConfig = {
  id: 'cultur',
  name: 'Cültür',
  createTheme: () => theme,
  builder: {
    Footer,
    Navbar: CulturNavbar,
    blocks: {
      BaseTeaser: CulturTeaser,
      Break: CulturBreakBlock,
    },
    date: { format: dateFormatter },
    meta: { siteTitle: 'Cültür' },
  },
  translations: { lng: 'de' },
  dateLocale: de,
};
