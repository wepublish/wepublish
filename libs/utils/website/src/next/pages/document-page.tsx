import { NormalizedCacheObject } from '@apollo/client';
import { DocumentContext } from 'next/document';
import {
  PublicEnv,
  WebsiteSettingsDocument,
  WebsiteSettingsFragment,
  getApiClient,
} from '@wepublish/website/api';
import {
  DocumentHeadTagsProps,
  documentGetInitialProps as muiDocumentGetInitialProps,
  DocumentHeadTags as MuiDocumentHeadTags,
} from '@mui/material-nextjs/v15-pagesRouter';
import { getApiUrl } from '../../lib/api-url';
import { googleFontsUrl } from '../../lib/google-fonts';
import '../../lib/website-globals';

const toInlineJson = (value: unknown) =>
  String(JSON.stringify(value)).replace(/</g, '\\u003c');

export type DocumentProps = DocumentHeadTagsProps & {
  websiteSettings: WebsiteSettingsFragment | undefined;
  publicEnv: PublicEnv;
};

export const DocumentHeadTags = (props: DocumentProps) => {
  const fontsUrl = googleFontsUrl(props.websiteSettings?.fonts);

  return (
    <>
      {fontsUrl && (
        <>
          <link
            rel="preconnect"
            href="https://fonts.googleapis.com"
          />

          <link
            rel="preconnect"
            href="https://fonts.gstatic.com"
            crossOrigin={'anonymous'}
          />

          <link
            href={fontsUrl}
            rel="stylesheet"
          />
        </>
      )}

      <MuiDocumentHeadTags {...props} />

      <script
        dangerouslySetInnerHTML={{
          __html: `window.WEBSITE_SETTINGS = ${toInlineJson(props.websiteSettings)}`,
        }}
      />

      <script
        dangerouslySetInnerHTML={{
          __html: `window.PUBLIC_ENV = ${toInlineJson(props.publicEnv)}`,
        }}
      />
    </>
  );
};

export const documentGetInitialProps = async (
  ctx: DocumentContext,
  getPublicEnv?: () => object
) => {
  const client = getApiClient(getApiUrl(), []);
  await client.query({ query: WebsiteSettingsDocument });
  const publicEnv: PublicEnv = {
    apiUrl: process.env.API_URL ?? '',
    ...(getPublicEnv?.() ?? {}),
  };

  const websiteSettings = (client.cache.extract() as NormalizedCacheObject)[
    'ROOT_QUERY'
  ]?.['websiteSettings'] as WebsiteSettingsFragment | undefined;

  const originalRenderPage = ctx.renderPage;
  ctx.renderPage = options => {
    const opts =
      typeof options === 'function' ?
        { enhanceComponent: options }
      : (options ?? {});

    return originalRenderPage({
      ...opts,
      enhanceApp: App => {
        const Enhanced = opts.enhanceApp ? opts.enhanceApp(App) : App;

        return function AppWithSettings(props) {
          const appProps = { ...props, websiteSettings, publicEnv };

          return <Enhanced {...appProps} />;
        } as typeof App;
      },
    });
  };

  const finalProps = await muiDocumentGetInitialProps(ctx);

  return {
    client,
    props: {
      ...finalProps,
      websiteSettings,
      publicEnv,
    },
  };
};
