import { SitemapSiteConfig } from '@wepublish/feed/website';

export const sitemapConfig: SitemapSiteConfig = {
  title: 'OnlineReports',
  description:
    'OnlineReports ist ein Onlinemedium, das über Politik, Wirtschaft, Kultur und Gesellschaft in den Kantonen Basel-Stadt und Baselland berichtet.',
  mode: 'index',
  pageUrls: ['/author', '/event', '/login', '/signup', '/mitmachen'],
  sitemapPath: '/sitemap',
};
