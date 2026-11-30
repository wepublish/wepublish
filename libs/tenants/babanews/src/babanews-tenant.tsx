import { NextWepublishLink } from '@wepublish/utils/website/link';
import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

import { BabanewsBlockRenderer } from './components/website-builder-overwrites/block-renderer/block-renderer';
import { BabanewsBanner } from './components/website-builder-overwrites/blocks/banner';
import { BabanewsTeaserGrid } from './components/website-builder-styled/blocks/teaser-grid-styled';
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

export const babanewsTenant: WebsiteTenantConfig = {
  id: 'babanews',
  name: 'baba news',
  createTheme: () => theme,
  builder: {
    elements: { Link: NextWepublishLink },
    date: { format: dateFormatter },
    blocks: {
      Renderer: BabanewsBlockRenderer,
      TeaserGrid: BabanewsTeaserGrid,
    },
    blockStyles: {
      Banner: BabanewsBanner,
    },
    meta: { siteTitle: 'baba news' },
  },
  blockStyles: ['Instagram'],
  translations: { lng: 'de' },
  dateLocale: de,
};
