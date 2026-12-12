import { generateFeed } from '@wepublish/feed/website';
import { createSsrClient } from '@wepublish/utils/website/tanstack/server';
import {
  ArticleListDocument,
  ArticleSort,
  SortOrder,
} from '@wepublish/website/api';

export const getFeed = async (requestUrl: string, siteUrl: string) => {
  const { pathname, search } = new URL(requestUrl);

  const generate = await generateFeed({
    id: `${siteUrl}${pathname}${search}`,
    link: siteUrl,
    title: 'OnlineReports',
    ttl: 10, // in minutes
    copyright: 'OnlineReports',
    categories: ['Basel', 'Basel Stadt', 'Basel Land', 'Journalism'],
    updated: new Date(),
    feedLinks: {
      json: `${siteUrl}/feed.json`,
      atom: `${siteUrl}/atom.xml`,
      rss: `${siteUrl}/rss.xml`,
    },
  });

  const { data } = await createSsrClient().query({
    query: ArticleListDocument,
    variables: {
      take: 50,
      sort: ArticleSort.PublishedAt,
      order: SortOrder.Descending,
    },
  });

  return generate(data?.articles.nodes ?? []);
};
