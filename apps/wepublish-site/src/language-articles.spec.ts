import { ApolloClient } from '@apollo/client';
import { TagDocument, TagType } from '@wepublish/website/api';

import {
  languageArticleVariables,
  languageTagVariables,
  prefetchLanguageArticles,
} from './language-articles';

describe('articles of a language', () => {
  it('finds the articles of a language by their tag', () => {
    expect(languageTagVariables('fr')).toEqual({
      tag: 'fr',
      type: TagType.Article,
    });
  });

  it('takes German without a language in the address', () => {
    expect(languageTagVariables('default').tag).toBe('de');
    expect(languageTagVariables(undefined).tag).toBe('de');
  });

  it('asks the API for one page of the articles with the tag', () => {
    expect(
      languageArticleVariables({ tagId: 'tag-de', page: 3, perPage: 10 })
    ).toEqual({
      take: 10,
      skip: 20,
      filter: { tags: ['tag-de'] },
    });
  });

  it('asks only for the articles of a person when given one', () => {
    expect(
      languageArticleVariables({
        tagId: 'tag-de',
        page: 1,
        perPage: 9,
        authorId: 'author-1',
      }).filter
    ).toEqual({ tags: ['tag-de'], authors: ['author-1'] });
  });

  describe('on the server', () => {
    const clientAnswering = (tag?: { id: string }) => {
      const query = vi.fn(options =>
        Promise.resolve(
          options.query === TagDocument ?
            { data: tag ? { tag } : undefined }
          : {}
        )
      );

      return { query } as unknown as Pick<ApolloClient, 'query'> & {
        query: typeof query;
      };
    };

    it('loads the first page of the articles of the language', async () => {
      const client = clientAnswering({ id: 'tag-fr' });

      await prefetchLanguageArticles(client, { locale: 'fr', perPage: 10 });

      expect(client.query).toHaveBeenCalledWith({
        query: TagDocument,
        variables: { tag: 'fr', type: TagType.Article },
      });
      expect(client.query).toHaveBeenLastCalledWith(
        expect.objectContaining({
          variables: { take: 10, skip: 0, filter: { tags: ['tag-fr'] } },
        })
      );
    });

    it('loads the page of the address', async () => {
      const client = clientAnswering({ id: 'tag-de' });

      await prefetchLanguageArticles(client, {
        locale: 'de',
        page: 3,
        perPage: 10,
      });

      expect(client.query).toHaveBeenLastCalledWith(
        expect.objectContaining({
          variables: { take: 10, skip: 20, filter: { tags: ['tag-de'] } },
        })
      );
    });

    it('loads no articles while the language has no tag yet', async () => {
      const client = clientAnswering();

      await prefetchLanguageArticles(client, { locale: 'de', perPage: 10 });

      expect(client.query).toHaveBeenCalledTimes(1);
    });
  });
});
