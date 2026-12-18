import { createTheme, ThemeOptions } from '@mui/material';
import { minimalTheme } from '@wepublish/ui';
import { WebsiteTenantConfig } from '@wepublish/website/builder';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';

const dateFormatter = (date: Date, includeTime = true) =>
  includeTime ?
    `${format(date, 'dd. MMMM yyyy')} um ${format(date, 'HH:mm')}`
  : format(date, 'dd. MMMM yyyy');

// No tenant lib: the CMS theme is layered over minimalTheme, so app.tsx must pass settingsTheme.
export const mediamakerscampConfig: WebsiteTenantConfig = {
  id: 'mediamakerscamp',
  name: 'mediamakerscamp',
  createTheme: (settingsTheme?: ThemeOptions) =>
    createTheme(minimalTheme, settingsTheme ?? {}),
  builder: {
    date: { format: dateFormatter },
    meta: { siteTitle: 'Media Makers Camp' },
  },
  translations: { lng: 'de' },
  dateLocale: de,
};
