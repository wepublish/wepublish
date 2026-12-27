import { SitemapSiteConfig } from '@wepublish/feed/website';

export const sitemapConfig: SitemapSiteConfig = {
  title: 'We.Publish',
  description:
    'Demo-Website von We.Publish, einer Open-Source-Plattform für unabhängige Medien.',
  pageUrls: ['/author', '/event', '/login', '/signup', '/mitmachen'],
  sitemapPath: '/sitemap',
};
