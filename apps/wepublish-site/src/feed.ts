import { generateFeed } from '@wepublish/feed/website';
import { createSsrClient } from '@wepublish/utils/website/tanstack/server';
import {
  ArticleListDocument,
  ArticleSort,
  SortOrder,
} from '@wepublish/website/api';

import { localizeUrl } from './localize-url';

export const getFeed = async (requestUrl: string, siteUrl: string) => {
  const { pathname, search } = new URL(requestUrl);

  const generate = await generateFeed({
    id: `${siteUrl}${pathname}${search}`,
    link: `${siteUrl}/de`,
    title: 'We.Publish',
    ttl: 10, // in minutes
    copyright: 'We.Publish',
    categories: ['OSS', 'CMS', 'Journalism'],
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

  const articles = (data?.articles.nodes ?? []).map(article => ({
    ...article,
    url: localizeUrl(siteUrl, article.slug, 'article'),
  }));

  return generate(articles);
};
