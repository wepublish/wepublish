import { createTheme, ThemeOptions } from '@mui/material';
import { minimalTheme } from '@wepublish/ui';
import {
  SITE_TIME_ZONE,
  WebsiteTenantConfig,
} from '@wepublish/website/builder';
import { de } from 'date-fns/locale';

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
 * What the Next `pages/_app.tsx` set up inline. glocal has no tenant lib: the
 * palette and fonts come from the CMS website settings, layered over
 * `minimalTheme` — so unlike most tenants, `createTheme` *does* read
 * `settingsTheme`, and `app.tsx` must pass it.
 */
export const glocalConfig: WebsiteTenantConfig = {
  id: 'glocal',
  name: 'glocal',
  createTheme: (settingsTheme?: ThemeOptions) =>
    createTheme(minimalTheme, settingsTheme ?? {}),
  builder: {
    date: { format: dateFormatter },
    meta: { siteTitle: 'We.Publish' },
  },
  translations: { lng: 'de' },
  dateLocale: de,
};
