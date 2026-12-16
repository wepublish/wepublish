// @vitest-environment node
import {
  NavigationListDocument,
  NewsletterUnsubscribeInfoDocument,
  NewsletterWebVersionDocument,
  PeerProfileDocument,
  V1_CLIENT_STATE_PROP_NAME,
} from '@wepublish/website/api';
import { NextPageContext } from 'next';

import {
  createNewsletterIssuePage,
  createNewsletterUnsubscribePage,
} from './newsletter-pages';

const queries: { query: unknown; variables?: unknown }[] = [];

// Without `mutate`: a page that unsubscribed on load would throw.
const client = {
  query: vi.fn(async (options: { query: unknown; variables?: unknown }) => {
    queries.push(options);

    return { data: {} };
  }),
  cache: {
    extract: () => ({ ROOT_QUERY: { queried: queries.length } }),
  },
};

vi.mock('@wepublish/website/api', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/website/api')>()),
  getApiClient: () => client,
}));

const ctx = (token: string) =>
  ({ req: { headers: {} }, query: { token } }) as unknown as NextPageContext;

const queried = () => queries.map(({ query }) => query);

const initialProps = async (
  page: { getInitialProps?: (ctx: NextPageContext) => unknown },
  token: string
) => (await page.getInitialProps?.(ctx(token))) as Record<string, unknown>;

describe('newsletter pages', () => {
  beforeEach(() => {
    queries.length = 0;
  });

  describe('createNewsletterUnsubscribePage', () => {
    const page = createNewsletterUnsubscribePage();

    it('loads the list of the link and the layout, and unsubscribes nobody', async () => {
      const props = await initialProps(page, 'unsubscribe-token');

      expect(queries).toContainEqual({
        query: NewsletterUnsubscribeInfoDocument,
        variables: { token: 'unsubscribe-token' },
      });
      expect(queried()).toEqual(
        expect.arrayContaining([NavigationListDocument, PeerProfileDocument])
      );
      expect(props).toMatchObject({ token: 'unsubscribe-token' });
      expect(props[V1_CLIENT_STATE_PROP_NAME]).toEqual({
        ROOT_QUERY: { queried: queries.length },
      });
    });

    it('asks the api nothing about the link of a test mail', async () => {
      await initialProps(page, 'test');

      expect(queried()).not.toContain(NewsletterUnsubscribeInfoDocument);
    });
  });

  describe('createNewsletterIssuePage', () => {
    const page = createNewsletterIssuePage();

    it('loads the web version of the issue and the layout', async () => {
      const props = await initialProps(page, 'issue-token');

      expect(queries).toContainEqual({
        query: NewsletterWebVersionDocument,
        variables: { token: 'issue-token' },
      });
      expect(queried()).toEqual(
        expect.arrayContaining([NavigationListDocument, PeerProfileDocument])
      );
      expect(props).toMatchObject({ token: 'issue-token' });
    });
  });
});
