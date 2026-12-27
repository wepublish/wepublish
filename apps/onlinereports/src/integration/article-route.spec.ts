import { isNotFound } from '@tanstack/react-router';

import { articleRoute } from './article-route';
import { loadArticle } from './load-article';

vi.mock('./load-article', async importOriginal => ({
  ...(await importOriginal<object>()),
  loadArticle: vi.fn(),
}));

const fakeClient = () => ({
  cache: { restore: vi.fn() },
  extract: () => ({}),
  query: vi.fn(async () => ({})),
});

const load = (by: 'slug' | 'id', value: string) => {
  const apolloClient = fakeClient();

  return {
    apolloClient,
    result: articleRoute(by).loader({
      context: { apolloClient } as never,
      params: { [by]: value },
    }),
  };
};

describe('articleRoute', () => {
  it.each([
    [
      'slug',
      'gezaenk-in-der-baselbieter-mitte-marcel-zimmermann-verlaesst-partei',
    ],
    ['id', '01a2644b-051d-7641-8cf7-6ae125dfa8b6'],
  ] as const)(
    'loads the article by its %s into the router cache',
    async (by, value) => {
      vi.mocked(loadArticle).mockResolvedValue({
        apollo: { ROOT_QUERY: {} },
        notFound: false,
      } as never);

      const { apolloClient, result } = load(by, value);
      await result;

      expect(loadArticle).toHaveBeenCalledWith({ data: { [by]: value } });
      expect(apolloClient.cache.restore).toHaveBeenCalled();
    }
  );

  it('answers an article the API does not know with the CMS 404 page', async () => {
    vi.mocked(loadArticle).mockResolvedValue({
      apollo: { ROOT_QUERY: {} },
      notFound: true,
    } as never);

    const { apolloClient, result } = load('slug', 'nope');

    expect(isNotFound(await result.catch(error => error))).toBe(true);
    expect(apolloClient.query).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { slug: '404' } })
    );
  });
});
