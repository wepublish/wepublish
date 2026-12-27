import { ApolloClient } from '@apollo/client';
import { ArticleListDocument, AuthorDocument } from '@wepublish/website/api';

import { prefetchAuthor } from './author-page';

describe('prefetchAuthor', () => {
  it('prefetches the page of articles the url asks for', async () => {
    const query = vi
      .fn()
      .mockImplementation(({ query }) =>
        Promise.resolve(
          query === AuthorDocument ?
            { data: { author: { id: 'author-1' } } }
          : { data: {} }
        )
      );

    const { prefetchArticles } = await prefetchAuthor(
      { query } as unknown as ApolloClient,
      { slug: 'jane', page: 2 }
    );
    await prefetchArticles();

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        query: ArticleListDocument,
        variables: expect.objectContaining({ take: 10, skip: 10 }),
      })
    );
  });
});
