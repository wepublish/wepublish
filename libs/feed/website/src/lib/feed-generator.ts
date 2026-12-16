import { getArticleSEO } from '@wepublish/article/website';
import { SlimArticleFragment } from '@wepublish/website/api';
import type { Feed, Item } from 'feed';

const escapeXml = (str: string): string => {
  return str.replace(/&/g, '&amp;');
};

export const generateFeed =
  ({
    categories = [],
    ...config
  }: Omit<
    ConstructorParameters<typeof Feed>[0] & {
      categories?: string[];
    },
    'generator'
  >) =>
  async (articles: SlimArticleFragment[]) => {
    const items = articles.map((article): Item => {
      const seo = getArticleSEO(article);

      const authors = article.latest.authors.map(({ author }) => ({
        name: author.name,
        link: author.url,
      }));

      return {
        title: seo.schema.headline ?? '',
        image:
          seo.schema.image ?
            {
              url: escapeXml(seo.schema.image.url),
              type: 'image/webp',
            }
          : undefined,
        description: seo.schema.description,
        content: article.latest.lead ?? undefined,
        author: authors.length ? authors : undefined,
        guid: article.id,
        link: article.url,
        date: new Date(article.publishedAt!),
        category: article.tags.map(tag => ({
          name: tag.tag ?? undefined,
          term: tag.tag ?? undefined,
        })),
      };
    });

    const Feed = (await import('feed')).Feed;
    const feed = new Feed({
      language: 'de',
      description: '',
      ...config,
      generator: 'We.Publish (https://github.com/wepublish/wepublish)',
    });

    for (const item of items) {
      feed.addItem(item);
    }

    for (const category of categories) {
      feed.addCategory(category);
    }

    return feed;
  };
