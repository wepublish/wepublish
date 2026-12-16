import { ApolloProvider } from '@apollo/client/react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { readSession } from '@wepublish/authentication/website/session';
import {
  EditorAuthTokenStorageKey,
  getApiClientV2,
} from '@wepublish/editor/api';
import {
  CollabTransportContext,
  websocketTransport,
} from '@wepublish/form/editor';
import {
  AuthProvider,
  FacebookProvider,
  FeaturesProvider,
  InstagramProvider,
  TwitterProvider,
} from '@wepublish/ui/editor';
import { SessionProvider } from '@wepublish/utils/website/session';
import { Locale } from 'date-fns';
import { de, enGB, fr } from 'date-fns/locale';
import { useEffect, useState } from 'react';
import { registerLocale, setDefaultLocale } from 'react-datepicker';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { IconContext } from 'react-icons';

import { App } from './app';
import { EditorCommandPaletteProvider } from './commandPalette/editorCommandPalette';
import { i18n, initI18N } from './i18n';
import { createEditorTheme } from './theme';
import { captureWepublishLoginResult } from './wepublishLogin';

const DATE_LOCALES: Record<string, Locale> = { de, en: enGB, fr };

const editorTheme = createEditorTheme();

let started = false;

const startEditor = () => {
  if (started) {
    return;
  }

  started = true;
  captureWepublishLoginResult();
  initI18N();
  Object.entries(DATE_LOCALES).forEach(([language, locale]) =>
    registerLocale(language, locale)
  );
};

const preventDefault = (event: Event) => event.preventDefault();

function ThemedApp({ basename }: EditorRootProps) {
  const { i18n } = useTranslation();

  setDefaultLocale(DATE_LOCALES[i18n.language] ? i18n.language : 'en');

  return (
    <ThemeProvider
      theme={editorTheme}
      defaultMode="system"
      noSsr
      disableTransitionOnChange
    >
      <CssBaseline enableColorScheme />
      <App basename={basename} />
    </ThemeProvider>
  );
}

export type EditorRootProps = { basename: string };

export function EditorRoot({ basename }: EditorRootProps) {
  startEditor();

  const [sessionToken] = useState(() => readSession(EditorAuthTokenStorageKey));

  useEffect(() => {
    window.addEventListener('dragover', preventDefault);
    window.addEventListener('drop', preventDefault);

    return () => {
      window.removeEventListener('dragover', preventDefault);
      window.removeEventListener('drop', preventDefault);
    };
  }, []);

  return (
    <I18nextProvider i18n={i18n}>
      <ApolloProvider client={getApiClientV2()}>
        <SessionProvider
          storageKey={EditorAuthTokenStorageKey}
          sessionToken={sessionToken}
          cookiePath={basename}
        >
          <AuthProvider>
            <FeaturesProvider>
              <CollabTransportContext.Provider value={websocketTransport}>
                <EditorCommandPaletteProvider>
                  <IconContext.Provider value={{ className: 'rs-icon' }}>
                    <FacebookProvider sdkLanguage={'en_US'}>
                      <InstagramProvider>
                        <TwitterProvider>
                          <ThemedApp basename={basename} />
                        </TwitterProvider>
                      </InstagramProvider>
                    </FacebookProvider>
                  </IconContext.Provider>
                </EditorCommandPaletteProvider>
              </CollabTransportContext.Provider>
            </FeaturesProvider>
          </AuthProvider>
        </SessionProvider>
      </ApolloProvider>
    </I18nextProvider>
  );
}
