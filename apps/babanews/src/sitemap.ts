import { SitemapSiteConfig } from '@wepublish/feed/website';

export const sitemapConfig: SitemapSiteConfig = {
  title: 'baba news',
  description:
    'baba news ist ein unabhängiges Online-Magazin aus der Schweiz, das aus einer multi-ethnischen Community berichtet und Menschen mit Migrationsgeschichte eine Plattform bietet.',
  pageUrls: ['/author', '/event', '/login', '/signup', '/mitmachen'],
  // Only read in `index` mode: the chunks live at /sitemap/<chunk> now, not /api/sitemap/<chunk>.
  sitemapPath: '/sitemap',
};
