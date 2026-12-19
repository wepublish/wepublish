import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Route } from '../routes/__root';

type Head = (ctx: { loaderData?: undefined }) => {
  meta?: Array<Record<string, string>>;
  links?: Array<Record<string, string>>;
};

const publicDir = join(__dirname, '../../public');

const MAGIC: Record<string, Buffer> = {
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  ico: Buffer.from([0x00, 0x00, 0x01, 0x00]),
};

const head = (Route.options.head as Head)({});

const iconLinks = (head.links ?? [])
  .filter(({ rel }) => /icon|manifest/.test(rel))
  .map(({ href }) => href);

const manifestIcons = (
  JSON.parse(readFileSync(join(publicDir, 'site.webmanifest'), 'utf8'))
    .icons as Array<{ src: string }>
).map(({ src }) => src);

describe('icon links', () => {
  it.each([...new Set([...iconLinks, ...manifestIcons])])(
    '%s is a decodable file in public/',
    href => {
      const file = join(publicDir, href);
      expect(existsSync(file)).toBe(true);

      const magic = MAGIC[href.split('.').pop() ?? ''];
      if (magic) {
        const bytes = readFileSync(file);
        expect(bytes.subarray(0, magic.length)).toEqual(magic);
        // A binary that went through a UTF-8 decoder once is valid UTF-8 afterwards.
        expect(() =>
          new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        ).toThrow();
      }
    }
  );
});

describe('head', () => {
  it('carries what pages/_document.tsx and _app.tsx put there', () => {
    expect(head.links).toEqual([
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
        rel: 'icon',
        type: 'image/png',
        href: '/favicon-96x96.png',
        sizes: '96x96',
      },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'shortcut icon', href: '/favicon.ico' },
      {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: '/apple-touch-icon.png',
      },
      { rel: 'manifest', href: '/site.webmanifest' },
    ]);
    expect(head.meta).toEqual([
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
      { name: 'apple-mobile-web-app-title', content: 'Media Makers Camp' },
    ]);
  });

  // React 19 keeps the first <title>: a shell default would beat every PageSEO.
  it('sets no title of its own', () => {
    expect(head.meta?.some(meta => 'title' in meta)).toBe(false);
  });
});
