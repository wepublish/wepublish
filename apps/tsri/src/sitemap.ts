import { SitemapSiteConfig } from '@wepublish/feed/website';

export const sitemapConfig: SitemapSiteConfig = {
  title: 'Tsüri.ch',
  description:
    'Tsüri.ch ist ein Stadtmagazin für Zürich mit einem täglichen Briefing zu Nachrichten, Geschichten und Tipps aus der Stadt.',
  mode: 'index',
  pageUrls: ['/author', '/event', '/login', '/mitmachen'],
  sitemapPath: '/sitemap',
};
