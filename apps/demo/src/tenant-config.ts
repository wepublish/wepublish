import { createTheme, ThemeOptions } from '@mui/material';
import { minimalTheme } from '@wepublish/ui';
import { WebsiteTenantConfig } from '@wepublish/website/builder';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';

const dateFormatter = (date: Date, includeTime = true) =>
  includeTime ?
    `${format(date, 'dd. MMMM yyyy')} um ${format(date, 'HH:mm')}`
  : format(date, 'dd. MMMM yyyy');

// No tenant lib: palette and fonts come from the CMS settings, so createTheme reads settingsTheme.
export const demoConfig: WebsiteTenantConfig = {
  id: 'demo',
  name: 'demo',
  createTheme: (settingsTheme?: ThemeOptions) =>
    createTheme(minimalTheme, settingsTheme ?? {}),
  builder: {
    date: { format: dateFormatter },
    meta: { siteTitle: 'We.Publish' },
  },
  translations: { lng: 'de' },
  dateLocale: de,
};
