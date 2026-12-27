import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentHeadTags, DocumentProps } from './document-page';

const scriptsOf = (html: string) =>
  [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, body]) => body);

describe('DocumentHeadTags', () => {
  it('keeps text from the settings inside its scripts', () => {
    const attack = '</script><script>window.HACKED = true</script>';
    const websiteSettings = {
      theme: { palette: { primary: { main: attack } } },
      fonts: [],
    } as unknown as DocumentProps['websiteSettings'];
    const publicEnv = { apiUrl: attack } as DocumentProps['publicEnv'];

    const html = renderToStaticMarkup(
      <DocumentHeadTags
        emotionStyleTags={[]}
        websiteSettings={websiteSettings}
        publicEnv={publicEnv}
      />
    );
    const scripts = scriptsOf(html);
    const window: Record<string, unknown> = {};

    expect(scripts).toHaveLength(2);

    for (const script of scripts) {
      new Function('window', script)(window);
    }

    expect(window['HACKED']).toBeUndefined();
    expect(window['WEBSITE_SETTINGS']).toEqual(websiteSettings);
    expect(window['PUBLIC_ENV']).toEqual(publicEnv);
  });

  it('leaves the settings undefined when there are none', () => {
    const html = renderToStaticMarkup(
      <DocumentHeadTags
        emotionStyleTags={[]}
        websiteSettings={undefined}
        publicEnv={
          { apiUrl: 'https://api.example.ch' } as DocumentProps['publicEnv']
        }
      />
    );

    expect(scriptsOf(html)[0]).toBe('window.WEBSITE_SETTINGS = undefined');
  });
});
