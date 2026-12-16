/// <reference types="vite/client" />
import { CacheProvider } from '@emotion/react';
import { ThemeProvider } from '@mui/material';
import {
  createRootRouteWithContext,
  HeadContent,
  ScriptOnce,
  Scripts,
} from '@tanstack/react-router';
import {
  bajourTenant,
  bajourTheme,
  robotoPreloads,
} from '@wepublish/tenant/bajour';
import { initWePublishTranslator } from '@wepublish/utils/website';
import { googleFontsUrl } from '@wepublish/utils/website/google-fonts';
import {
  ApolloRouterContext,
  getRenderEmotionCache,
  prefetchShared,
  WebsiteOrEditor,
  WepublishApolloProvider,
} from '@wepublish/utils/website/tanstack';
import { PublicEnv, WebsiteSettingsFragment } from '@wepublish/website/api';
import { setDefaultOptions } from 'date-fns';
import { ReactNode, useState } from 'react';
import { z } from 'zod';
import { zodI18nMap } from 'zod-i18n-map';

import { App } from '../app';
import { getPublicEnvFn } from '../integration/public-env';
import { redirectOnNavigation } from '../integration/redirect-on-navigation';

setDefaultOptions({ locale: bajourTenant.dateLocale });
initWePublishTranslator(
  bajourTenant.translations.overrides?.[bajourTenant.translations.lng]
);
z.setErrorMap(zodI18nMap);

const googleFontLinks = (settings: WebsiteSettingsFragment | undefined) => {
  const href = googleFontsUrl(settings?.fonts);

  return href ?
      [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        {
          rel: 'preconnect',
          href: 'https://fonts.gstatic.com',
          crossOrigin: 'anonymous' as const,
        },
        { rel: 'stylesheet', href },
      ]
    : [];
};

export const Route = createRootRouteWithContext<ApolloRouterContext>()({
  // Document data, as _document.getInitialProps was: a navigation must not reload it.
  staleTime: Infinity,
  shouldReload: false,
  beforeLoad: redirectOnNavigation,
  loader: async ({ context: { apolloClient } }) => {
    const [websiteSettings, publicEnv] = await Promise.all([
      prefetchShared(apolloClient),
      getPublicEnvFn(),
    ]);

    return { websiteSettings, publicEnv };
  },
  head: ({ loaderData }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
      { name: 'msapplication-TileColor', content: '#ffffff' },
      { name: 'theme-color', content: '#ffffff' },
    ],
    links: [
      { rel: 'alternate', type: 'application/rss+xml', href: '/rss.xml' },
      { rel: 'alternate', type: 'application/atom+xml', href: '/atom.xml' },
      { rel: 'alternate', type: 'application/feed+json', href: '/feed.json' },
      {
        rel: 'sitemap',
        type: 'application/xml',
        title: 'Sitemap',
        href: '/sitemap.xml',
      },
      {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: '/apple-touch-icon.png',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '32x32',
        href: '/favicon-32x32.png',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '16x16',
        href: '/favicon-16x16.png',
      },
      { rel: 'manifest', href: '/site.webmanifest' },
      { rel: 'mask-icon', href: '/safari-pinned-tab.svg', color: '#000000' },
      ...robotoPreloads.map(href => ({
        rel: 'preload',
        as: 'font',
        type: 'font/woff2',
        href,
        crossOrigin: 'anonymous' as const,
      })),
      ...googleFontLinks(loaderData?.websiteSettings),
    ],
  }),
  shellComponent: RootDocument,
});

// JSON.stringify alone is unsafe in a <script>: `</script>` closes it.
const toInlineJson = (value: unknown) =>
  JSON.stringify(value ?? null).replace(/</g, '\\u003c');

function RootDocument({ children }: { children: ReactNode }) {
  const { apolloClient } = Route.useRouteContext();
  const { publicEnv, websiteSettings } = Route.useLoaderData() as {
    publicEnv: PublicEnv;
    websiteSettings: WebsiteSettingsFragment | undefined;
  };

  // One cache per request on the server, or the second request ships no styles.
  const [emotionCache] = useState(getRenderEmotionCache);

  return (
    <html lang="de">
      <head>
        <meta
          name="emotion-insertion-point"
          content=""
        />

        <HeadContent />

        {/* Must stay the first script: the bundle reads process.env.X from window.PUBLIC_ENV. */}
        <ScriptOnce
          children={`window.PUBLIC_ENV = Object.assign({}, window.PUBLIC_ENV, ${toInlineJson(publicEnv)})`}
        />
        <ScriptOnce
          children={`window.WEBSITE_SETTINGS = ${toInlineJson(websiteSettings)}`}
        />
      </head>

      <body>
        <CacheProvider value={emotionCache}>
          <ThemeProvider theme={bajourTheme}>
            <WepublishApolloProvider client={apolloClient}>
              <WebsiteOrEditor
                website={
                  <App
                    websiteSettings={websiteSettings}
                    stripeKey={
                      publicEnv?.STRIPE_PUBLIC_KEY as string | undefined
                    }
                    mailchimpPopupScriptUrl={
                      publicEnv?.MAILCHIMP_POPUP_SCRIPT_URL as
                        string | undefined
                    }
                  >
                    {children}
                  </App>
                }
              >
                {children}
              </WebsiteOrEditor>
            </WepublishApolloProvider>
          </ThemeProvider>
        </CacheProvider>

        <Scripts />
      </body>
    </html>
  );
}
