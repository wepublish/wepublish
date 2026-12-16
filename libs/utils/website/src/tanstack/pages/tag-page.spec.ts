import { ApolloClient, CombinedGraphQLErrors } from '@apollo/client';
import {
  ArticleListDocument,
  PageDocument,
  TagDocument,
} from '@wepublish/website/api';

import { prefetchTag } from './tag-page';

const clientReturning = (tagResult: unknown) => {
  const query = vi
    .fn()
    .mockImplementation(({ query }) =>
      Promise.resolve(query === TagDocument ? tagResult : { data: {} })
    );

  return { client: { query } as unknown as ApolloClient, query };
};

describe('prefetchTag', () => {
  it('returns null without fetching articles when the api has no data', async () => {
    const { client, query } = clientReturning({ data: null });

    await expect(
      prefetchTag(client, { tag: '[object Object]' })
    ).resolves.toBeNull();
    expect(query).not.toHaveBeenCalledWith(
      expect.objectContaining({ query: ArticleListDocument })
    );
  });

  it('returns null when the tag does not exist', async () => {
    const { client } = clientReturning({ data: { tag: null } });

    await expect(prefetchTag(client, { tag: 'unknown' })).resolves.toBeNull();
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

    await expect(prefetchTag(client, { tag: 'unknown' })).resolves.toBeNull();
  });

  it('throws when the api fails, so the route answers 500 and the page cache keeps the tag page instead of dropping it for a 404', async () => {
    const { client } = clientReturning({
      data: undefined,
      error: new Error('Response not successful: Received status code 502'),
    });

    await expect(prefetchTag(client, { tag: 'klima' })).rejects.toThrow(
      'The api failed to answer'
    );
  });

  it('prefetches the articles of an existing tag', async () => {
    const tag = { id: 'tag-1', tag: 'klima' };
    const { client, query } = clientReturning({ data: { tag } });

    await expect(prefetchTag(client, { tag: 'klima' })).resolves.toEqual({
      tag,
      content: tag,
    });
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        query: ArticleListDocument,
        variables: expect.objectContaining({ filter: { tags: ['tag-1'] } }),
      })
    );
    expect(query).not.toHaveBeenCalledWith(
      expect.objectContaining({ query: PageDocument })
    );
  });

  it('prefetches the page chosen for the tag instead of its articles', async () => {
    const tag = { id: 'tag-1', tag: 'klima', pageId: 'page-1' };
    const { client, query } = clientReturning({ data: { tag } });

    await expect(prefetchTag(client, { tag: 'klima' })).resolves.toEqual({
      tag,
      content: { data: {} },
      shell: { showNavigation: true, showFooter: true },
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

  it('prefetches the page the url asks for', async () => {
    const { client, query } = clientReturning({
      data: { tag: { id: 'tag-1', tag: 'klima' } },
    });

    await prefetchTag(client, { tag: 'klima', page: 3 });

    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        query: ArticleListDocument,
        variables: expect.objectContaining({ take: 25, skip: 50 }),
      })
    );
  });
});
