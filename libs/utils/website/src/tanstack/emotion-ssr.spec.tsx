// @vitest-environment node
import { CacheProvider, css } from '@emotion/react';
import { renderToString } from 'react-dom/server';
import { getRenderEmotionCache } from './emotion';
import { withEmotionExtraction } from './emotion-ssr';

const render = async (styles: string) => {
  const fetch = withEmotionExtraction(
    () =>
      new Response(
        renderToString(
          <CacheProvider value={getRenderEmotionCache()}>
            <html>
              <head />
              <body>
                <p
                  css={css`
                    ${styles}
                  `}
                />
              </body>
            </html>
          </CacheProvider>
        ),
        { headers: { 'content-type': 'text/html' } }
      )
  );
  const response = await fetch(new Request('https://site.test/'));

  return response.text();
};

describe('withEmotionExtraction', () => {
  it.each(['$`', "$'", '$&', '$$'])(
    'puts a style that contains %s into the head as it is',
    async pattern => {
      expect(await render(`content:"${pattern}";`)).toContain(
        `content:"${pattern}";}</style></head>`
      );
    }
  );
});
