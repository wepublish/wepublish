import { editorI18n } from '@wepublish/editor/api';
import { humanizeError } from '@wepublish/ui/editor';
import { format as formatDate, isDate, Locale } from 'date-fns';
import {
  de as deLocale,
  enGB as enLocale,
  fr as frLocale,
} from 'date-fns/locale';
import LanguageDetector from 'i18next-browser-languagedetector';

import de from './locales/de.json';
import en from './locales/en.json';
import fr from './locales/fr.json';

export const i18n = editorI18n;

export const LANGUAGE_STORAGE_KEY = 'wepublish:editor:language';

const SHARED_LANGUAGE_STORAGE_KEY = 'i18nextLng';

const dateFormatMap = new Map<string, Locale>([
  ['de', deLocale],
  ['en', enLocale],
  ['fr', frLocale],
]);

const adoptSharedLanguage = () => {
  const shared = localStorage.getItem(SHARED_LANGUAGE_STORAGE_KEY);

  if (shared && !localStorage.getItem(LANGUAGE_STORAGE_KEY)) {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, shared);
  }
};

export const initI18N = () => {
  adoptSharedLanguage();

  return i18n.use(LanguageDetector).init({
    fallbackLng: 'en',
    debug: false,
    resources: {
      en,
      de,
      fr,
    },
    detection: {
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
    },
    interpolation: {
      escapeValue: false,
      alwaysFormat: true,
      format: (value, format, lng = 'en') => {
        if (isDate(value) && format !== undefined) {
          const myLocale = dateFormatMap.get(lng);
          return formatDate(value, format, { locale: myLocale });
        }
        if (value instanceof Error) {
          return humanizeError(value);
        }
        return value;
      },
    },
  });
};
