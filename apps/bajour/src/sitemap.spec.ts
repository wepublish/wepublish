import { SitemapPageFragment } from '@wepublish/website/api';

import { REDIRECT_RULES, resolveRedirect } from './redirects';
import { sitemapConfig } from './sitemap';

const page = (slug: string): SitemapPageFragment => ({
  __typename: 'Page',
  id: slug,
  slug,
  url: `https://bajour.ch/${slug}`,
  publishedAt: '2026-11-01T00:00:00.000Z',
  latest: { __typename: 'PageRevision', publishedAt: null },
});

// Every single-segment redirect source in redirects.ts, e.g. /^\/spende$/i
const redirectedSlugs = () =>
  REDIRECT_RULES.map(
    ([pattern]) => /^\^\\\/([\w-]+)\$$/.exec(pattern.source)?.[1]
  ).filter((slug): slug is string => !!slug);

describe('bajour sitemap', () => {
  it('leaves out the pages redirects.ts sends elsewhere', () => {
    const slugs = redirectedSlugs();

    expect(slugs).toEqual(
      expect.arrayContaining([
        'home',
        'spende',
        'unterstuetzen',
        'member-uebersicht',
        'goenner-uebersicht',
      ])
    );
    for (const slug of slugs) {
      expect(resolveRedirect(`/${slug}`, '')).not.toBeNull();
      expect(sitemapConfig.filterPage?.(page(slug))).toBe(false);
    }
  });

  it('keeps every other page', () => {
    expect(sitemapConfig.filterPage?.(page('impressum'))).toBe(true);
  });

  it('lists its chunks where the TanStack routes serve them', () => {
    expect(sitemapConfig.sitemapPath).toBe('/sitemap');
  });
});
