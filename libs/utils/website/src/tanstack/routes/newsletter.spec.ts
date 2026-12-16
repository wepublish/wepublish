import { ApolloClient } from '@apollo/client';
import {
  NewsletterUnsubscribeInfoDocument,
  NewsletterWebVersionDocument,
} from '@wepublish/website/api';

import { newsletterIssueRoute, newsletterUnsubscribeRoute } from './newsletter';

// Without `mutate`: a loader that unsubscribed would throw.
const clientWith = () => {
  const query = vi.fn().mockResolvedValue({ data: {} });

  return { query, apolloClient: { query } as unknown as ApolloClient };
};

describe('newsletterUnsubscribeRoute', () => {
  it('loads the list of the link and unsubscribes nobody', async () => {
    const { query, apolloClient } = clientWith();

    await newsletterUnsubscribeRoute().loader({
      context: { apolloClient },
      params: { token: 'unsubscribe-token' },
    });

    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith({
      query: NewsletterUnsubscribeInfoDocument,
      variables: { token: 'unsubscribe-token' },
    });
  });

  it('asks the api nothing about the link of a test mail', async () => {
    const { query, apolloClient } = clientWith();

    await newsletterUnsubscribeRoute().loader({
      context: { apolloClient },
      params: { token: 'test' },
    });

    expect(query).not.toHaveBeenCalled();
  });
});

describe('newsletterIssueRoute', () => {
  it('loads the web version of the issue', async () => {
    const { query, apolloClient } = clientWith();

    await newsletterIssueRoute().loader({
      context: { apolloClient },
      params: { token: 'issue-token' },
    });

    expect(query).toHaveBeenCalledWith({
      query: NewsletterWebVersionDocument,
      variables: { token: 'issue-token' },
    });
  });
});
