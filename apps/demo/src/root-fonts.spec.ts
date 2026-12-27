import { FontStyle, FontWeight } from '@wepublish/website/api';
import { Route } from './routes/__root';

describe('the root route', () => {
  it('loads the fonts uploaded in the editor', () => {
    const head = Route.options.head?.({
      loaderData: {
        websiteSettings: {
          fonts: [
            {
              name: 'Lora',
              weight: [FontWeight.Regular],
              style: [FontStyle.Normal],
              document: { url: 'https://media.example.ch/lora.woff2' },
            },
          ],
        },
      },
    } as never) as { styles?: { children?: string }[] } | undefined;

    expect(head?.styles?.[0]?.children).toContain(
      '@font-face{font-family:"Lora";src:url("https://media.example.ch/lora.woff2");font-weight:400;font-style:normal'
    );
  });
});
