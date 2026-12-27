import { createTheme, ThemeOptions } from '@mui/material';
import { minimalTheme } from '@wepublish/ui';
import { WebsiteTenantConfig } from '@wepublish/website/builder';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';

const dateFormatter = (date: Date, includeTime = true) =>
  includeTime ?
    `${format(date, 'dd. MMMM yyyy')} um ${format(date, 'HH:mm')}`
  : format(date, 'dd. MMMM yyyy');

// No tenant lib: palette and fonts come from the CMS website settings over minimalTheme.
export const neuewegeConfig: WebsiteTenantConfig = {
  id: 'neuewege',
  name: 'neuewege',
  createTheme: (settingsTheme?: ThemeOptions) =>
    createTheme(minimalTheme, settingsTheme ?? {}),
  builder: {
    date: { format: dateFormatter },
    meta: { siteTitle: 'Neue Wege' },
  },
  translations: {
    lng: 'de',
    overrides: {
      de: {
        paymentMethodLabels: {
          payrexx: 'Karte oder TWINT',
          'payrexx-subscription': 'Karte oder TWINT',
        },
      },
    },
  },
  dateLocale: de,
};
