import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Route as RootRoute } from '../routes/__root';

const publicDir = join(__dirname, '../../public');

type Link = { rel?: string; href?: string };

const headLinks = () =>
  (
    RootRoute.options.head as unknown as (ctx: { loaderData?: unknown }) => {
      links: Link[];
    }
  )({ loaderData: undefined }).links;

describe('the files the document points at', () => {
  // A link to a file that is not there is a 404 on every page view.
  it('has every icon and the manifest the head links in public/', () => {
    const files = headLinks().filter(({ rel }) =>
      /^(icon|apple-touch-icon|mask-icon|manifest)$/.test(rel ?? '')
    );

    expect(files.length).toBeGreaterThan(0);
    expect(
      files
        .map(({ href }) => href ?? '')
        .filter(href => !existsSync(join(publicDir, href)))
    ).toEqual([]);
  });
});

describe('robots.txt', () => {
  const robots = readFileSync(join(publicDir, 'robots.txt'), 'utf8');

  it('lets every crawler in, as the Next app did', () => {
    expect(robots).toMatch(/^User-agent: \*$/m);
    expect(robots).toMatch(/^Allow: \/$/m);
  });

  it('names the sitemap where this app serves it', () => {
    expect(robots).toMatch(
      /^Sitemap: https:\/\/www\.zwoelf\.ch\/sitemap\.xml$/m
    );
  });
});
