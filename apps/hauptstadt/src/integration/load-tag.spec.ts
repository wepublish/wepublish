import { ApolloClient, CombinedGraphQLErrors } from '@apollo/client';
import {
  ArticleListDocument,
  PageDocument,
  TagDocument,
} from '@wepublish/website/api';

import { prefetchTagPage } from './load-tag';

const clientReturning = (tagResult: unknown) => {
  const query = vi
    .fn()
    .mockImplementation(({ query }) =>
      Promise.resolve(query === TagDocument ? tagResult : { data: {} })
    );

  return { client: { query } as unknown as ApolloClient, query };
};

describe('prefetchTagPage', () => {
  it('returns null when the tag does not exist', async () => {
    const { client } = clientReturning({ data: { tag: null } });

    await expect(prefetchTagPage(client, 'unknown')).resolves.toBeNull();
  });

  it('returns null when the api answers 404 for the tag', async () => {
    const { client } = clientReturning({
      data: null,
      error: new CombinedGraphQLErrors({
        data: null,
        errors: [
          {
            message: 'Tag unknown was not found.',
            extensions: { status: 404 },
          },
        ],
      }),
    });

    await expect(prefetchTagPage(client, 'unknown')).resolves.toBeNull();
  });

  it('throws when the api fails, so the route answers 500 and the page cache keeps the tag page instead of dropping it for a 404', async () => {
    const { client } = clientReturning({
      data: undefined,
      error: new Error('Response not successful: Received status code 502'),
    });

    await expect(prefetchTagPage(client, 'klima')).rejects.toThrow(
      'The api failed to answer'
    );
  });

  it('prefetches the articles of an existing tag', async () => {
    const { client, query } = clientReturning({
      data: { tag: { id: 'tag-1', tag: 'klima' } },
    });

    await expect(prefetchTagPage(client, 'klima')).resolves.not.toBeNull();
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({ query: ArticleListDocument })
    );
  });

  it('keeps the tag filter and prefetches the page chosen for the tag instead of its articles', async () => {
    const { client, query } = clientReturning({
      data: { tag: { id: 'tag-1', tag: 'klima', pageId: 'page-1' } },
    });

    const result = await prefetchTagPage(client, 'klima');

    expect(result?.articleFilter).toEqual({ tags: ['tag-1'] });
    expect(result?.pageForTag?.shell).toEqual({
      showNavigation: true,
      showFooter: true,
    });
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        query: PageDocument,
        variables: { id: 'page-1' },
      })
    );
    expect(query).not.toHaveBeenCalledWith(
      expect.objectContaining({ query: ArticleListDocument })
    );
  });
});
