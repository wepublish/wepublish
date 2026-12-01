import { Article, Page } from '@prisma/client';

import { WepublishSiteURLAdapter } from './url-adapter-wepublish-site';

const adapter = new WepublishSiteURLAdapter();

describe('WepublishSiteURLAdapter', () => {
  it.each(['de', 'fr', 'en'])(
    'leaves the language out of the address of an article in %s',
    async locale => {
      expect(
        await adapter.getArticleUrl({
          id: 'article-id',
          slug: `vision-${locale}`,
        } as Article)
      ).toBe('/a/vision');
    }
  );

  it.each(['de', 'fr', 'en'])(
    'leaves the language out of the address of a page in %s',
    async locale => {
      expect(
        await adapter.getPageUrl({
          id: 'page-id',
          slug: `about-${locale}`,
        } as Page)
      ).toBe('/about');
    }
  );
});
