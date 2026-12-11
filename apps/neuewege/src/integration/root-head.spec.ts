import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Route } from '../routes/__root';

type Head = (ctx: { loaderData?: undefined }) => {
  links?: Array<{ rel: string; href: string }>;
};

const publicDir = join(__dirname, '../../public');

const MAGIC: Record<string, Buffer> = {
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  ico: Buffer.from([0x00, 0x00, 0x01, 0x00]),
};

const iconLinks = ((Route.options.head as Head)({}).links ?? [])
  .filter(({ rel }) => /icon|manifest/.test(rel))
  .map(({ href }) => href);

const manifestIcons = (
  JSON.parse(readFileSync(join(publicDir, 'site.webmanifest'), 'utf8'))
    .icons as Array<{ src: string }>
).map(({ src }) => src);

// master's icon PNGs went through a UTF-8 decoder once (0x89 became U+FFFD).
describe('icon links', () => {
  it.each([...new Set([...iconLinks, ...manifestIcons])])(
    '%s is a decodable file in public/',
    href => {
      const file = join(publicDir, href);
      expect(existsSync(file)).toBe(true);

      const magic = MAGIC[href.split('.').pop() ?? ''];
      if (magic) {
        expect(readFileSync(file).subarray(0, magic.length)).toEqual(magic);
      }
    }
  );
});
