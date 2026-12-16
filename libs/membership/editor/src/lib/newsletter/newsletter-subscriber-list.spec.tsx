import { screen, waitFor, within } from '@testing-library/react';
import {
  type AddNewsletterSubscriberMutationVariables,
  type FullNewsletterSubscriberFragment,
  NewsletterSubscriberSource,
  NewsletterSubscriberStatus,
  type NewsletterSubscribersQueryVariables,
  type RemoveNewsletterSubscriberMutationVariables,
} from '@wepublish/editor/api';
import {
  renderEditorForm,
  userFixture,
  userListMock,
} from '@wepublish/form/editor/testing';
import {
  CanGetNewsletterSubscribers,
  CanUpdateNewsletterSubscribers,
} from '@wepublish/permissions';
import { AuthContext, type AuthContextState } from '@wepublish/ui/editor';
import i18next from 'i18next';
import type { GraphQLFormattedError } from 'graphql';
import { I18nextProvider } from 'react-i18next';

import {
  addNewsletterSubscriberMock,
  newsletterSubscriberCountsMock,
  newsletterSubscriberMock,
  newsletterSubscribersMock,
  removeNewsletterSubscriberMock,
  sessionWith,
  subscriberFixture,
} from '../../testing/newsletter-mocks';
import { NewsletterSubscriberList } from './newsletter-subscriber-list';

const i18n = i18next.createInstance();

void i18n.init({
  lng: 'en',
  initImmediate: false,
  interpolation: { escapeValue: false },
  resources: {
    en: {
      translation: {
        newsletter: {
          subscribers: {
            filterAll: 'All ({{count}})',
            filterSubscribed: 'Confirmed ({{count}})',
            filterPending: 'Pending ({{count}})',
            filterUnsubscribed: 'Unsubscribed ({{count}})',
            reAddBody: 'Unsubscribed on {{date}}.',
          },
        },
      },
    },
  },
});

const anna = subscriberFixture();
const ben = subscriberFixture({
  id: 'subscriber-2',
  source: NewsletterSubscriberSource.Auto,
  status: NewsletterSubscriberStatus.Unsubscribed,
  receiving: false,
  unsubscribedAt: '2026-03-01T00:00:00.000Z',
  user: {
    __typename: 'SensitiveDataUser',
    id: 'user-3',
    name: 'Beispiel',
    firstName: 'Ben',
    email: 'ben@example.com',
  },
});

const carla = userFixture('user-2', 'Carla', 'Kunde');

const requested =
  vi.fn<(variables: NewsletterSubscribersQueryVariables) => void>();
const added =
  vi.fn<(variables: AddNewsletterSubscriberMutationVariables) => void>();
const removed =
  vi.fn<(variables: RemoveNewsletterSubscriberMutationVariables) => void>();

type RenderOptions = {
  subscribers?: FullNewsletterSubscriberFragment[];
  requiresSubscription?: boolean;
  session?: AuthContextState;
  existing?: FullNewsletterSubscriberFragment | null;
  addResult?: FullNewsletterSubscriberFragment;
  addErrors?: GraphQLFormattedError[];
};

const renderList = ({
  subscribers = [anna, ben],
  requiresSubscription = false,
  session = sessionWith(
    CanGetNewsletterSubscribers.id,
    CanUpdateNewsletterSubscribers.id
  ),
  existing = null,
  addResult = subscriberFixture({
    id: 'subscriber-3',
    source: NewsletterSubscriberSource.Editor,
    user: {
      __typename: 'SensitiveDataUser',
      id: carla.id,
      name: carla.name,
      firstName: carla.firstName,
      email: carla.email,
    },
  }),
  addErrors,
}: RenderOptions = {}) =>
  renderEditorForm(
    <AuthContext.Provider value={session}>
      <I18nextProvider i18n={i18n}>
        <NewsletterSubscriberList
          listId="list-1"
          requiresSubscription={requiresSubscription}
        />
      </I18nextProvider>
    </AuthContext.Provider>,
    {
      mocks: [
        newsletterSubscribersMock(subscribers, requested),
        newsletterSubscriberCountsMock({
          subscribed: 5,
          pending: 2,
          unsubscribed: 1,
        }),
        newsletterSubscriberMock(existing),
        addNewsletterSubscriberMock(added, addResult, addErrors),
        removeNewsletterSubscriberMock(removed, anna),
        userListMock([carla]),
      ] as never,
    }
  );

const loaded = () => screen.findByText('anna@example.com');

const rowOf = (email: string) => {
  const row = screen.getByText(email).closest('tr');

  if (!row) {
    throw new Error(`No row for ${email}`);
  }

  return within(row);
};

const lastRequest = () => requested.mock.calls.at(-1)?.[0];

type User = ReturnType<typeof renderList>['user'];

const addCarla = async (user: User) => {
  await user.click(
    screen.getByRole('button', { name: 'newsletter.subscribers.add' })
  );

  const dialog = within(await screen.findByRole('dialog'));

  await user.click(
    dialog.getByRole('combobox', { name: 'newsletter.subscribers.addUser' })
  );
  await user.click(await screen.findByRole('option', { name: /Carla Kunde/ }));
  await user.click(
    dialog.getByRole('button', { name: 'newsletter.subscribers.addConfirm' })
  );
};

beforeEach(() => {
  requested.mockClear();
  added.mockClear();
  removed.mockClear();
});

describe('NewsletterSubscriberList', () => {
  it('names an imported sign-up as such', async () => {
    renderList({
      subscribers: [
        subscriberFixture({ source: NewsletterSubscriberSource.Import }),
      ],
    });

    await loaded();

    expect(
      rowOf('anna@example.com').getByText('newsletter.subscribers.sourceImport')
    ).toBeInTheDocument();
  });

  it('lists the people with their status, source and dates', async () => {
    renderList();

    await loaded();

    const annaRow = rowOf('anna@example.com');

    expect(annaRow.getByText('Anna Muster')).toBeInTheDocument();
    expect(
      annaRow.getByText('newsletter.subscribers.statusSubscribed')
    ).toBeInTheDocument();
    expect(
      annaRow.getByText('newsletter.subscribers.sourceSelf')
    ).toBeInTheDocument();
    expect(
      annaRow.getByText(
        new Date('2026-01-05T00:00:00.000Z').toLocaleDateString()
      )
    ).toBeInTheDocument();

    const benRow = rowOf('ben@example.com');

    expect(
      benRow.getByText('newsletter.subscribers.statusUnsubscribed')
    ).toBeInTheDocument();
    expect(
      benRow.getByText('newsletter.subscribers.sourceAuto')
    ).toBeInTheDocument();
    expect(
      benRow.getByText(
        new Date('2026-03-01T00:00:00.000Z').toLocaleDateString()
      )
    ).toBeInTheDocument();
    expect(lastRequest()).toStrictEqual({
      listId: 'list-1',
      filter: {},
      take: 20,
      skip: 0,
    });
  });

  it('counts the people per status', async () => {
    renderList();

    expect(
      await screen.findByRole('button', { name: 'All (8)' })
    ).toHaveAttribute('aria-pressed', 'true');
    expect(
      screen.getByRole('button', { name: 'Confirmed (5)' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Pending (2)' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Unsubscribed (1)' })
    ).toBeInTheDocument();
  });

  it('filters by status', async () => {
    const { user } = renderList();

    await loaded();
    await user.click(
      await screen.findByRole('button', { name: 'Pending (2)' })
    );

    await waitFor(() =>
      expect(lastRequest()).toStrictEqual({
        listId: 'list-1',
        filter: { status: NewsletterSubscriberStatus.Pending },
        take: 20,
        skip: 0,
      })
    );
    expect(screen.getByRole('button', { name: 'Pending (2)' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
  });

  it('searches by name or email', async () => {
    const { user } = renderList();

    await loaded();
    await user.type(
      screen.getByRole('searchbox', { name: 'newsletter.subscribers.search' }),
      'anna'
    );

    await waitFor(() =>
      expect(lastRequest()).toStrictEqual({
        listId: 'list-1',
        filter: { q: 'anna' },
        take: 20,
        skip: 0,
      })
    );
  });

  it('pages through the people', async () => {
    const many = Array.from({ length: 25 }, (_, index) =>
      subscriberFixture({
        id: `subscriber-${index}`,
        user: {
          __typename: 'SensitiveDataUser',
          id: `user-${index}`,
          name: `Person ${index}`,
          firstName: null,
          email: `person-${index}@example.com`,
        },
      })
    );
    const { user } = renderList({ subscribers: many });

    await screen.findByText('person-0@example.com');
    await user.click(
      screen.getByRole('button', { name: 'listView.pagination.next' })
    );

    await waitFor(() =>
      expect(lastRequest()).toStrictEqual({
        listId: 'list-1',
        filter: {},
        take: 20,
        skip: 20,
      })
    );
    expect(
      await screen.findByText('person-20@example.com')
    ).toBeInTheDocument();
  });

  it('says whether people currently receive a subscriber-only list', async () => {
    renderList({ requiresSubscription: true });

    await loaded();

    expect(
      screen.getByRole('columnheader', {
        name: 'newsletter.subscribers.receiving',
      })
    ).toBeInTheDocument();
    expect(rowOf('anna@example.com').getByText('yes')).toBeInTheDocument();
    expect(rowOf('ben@example.com').getByText('no')).toBeInTheDocument();
  });

  it('leaves out whether people receive a public list', async () => {
    renderList();

    await loaded();

    expect(
      screen.queryByRole('columnheader', {
        name: 'newsletter.subscribers.receiving',
      })
    ).not.toBeInTheDocument();
  });

  it('adds a person who never unsubscribed straight away', async () => {
    const { user } = renderList();

    await loaded();
    await addCarla(user);

    await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
    expect(added.mock.calls[0][0]).toStrictEqual({
      listId: 'list-1',
      userId: 'user-2',
      force: false,
    });
    expect(
      await screen.findByText('newsletter.subscribers.added')
    ).toBeInTheDocument();
  });

  it('warns when an added person does not get a subscriber-only list yet', async () => {
    const { user } = renderList({
      requiresSubscription: true,
      addResult: subscriberFixture({ receiving: false }),
    });

    await loaded();
    await addCarla(user);

    expect(
      await screen.findByText('newsletter.subscribers.addedNotReceiving')
    ).toBeInTheDocument();
  });

  it('asks before adding a person who unsubscribed', async () => {
    const { user } = renderList({
      existing: subscriberFixture({
        status: NewsletterSubscriberStatus.Unsubscribed,
        unsubscribedAt: '2026-03-01T00:00:00.000Z',
      }),
    });

    await loaded();
    await addCarla(user);

    const dialog = within(
      await screen.findByRole('dialog', {
        name: 'newsletter.subscribers.reAddTitle',
      })
    );

    expect(
      dialog.getByText(
        `Unsubscribed on ${new Date('2026-03-01T00:00:00.000Z').toLocaleDateString()}.`
      )
    ).toBeInTheDocument();
    expect(added).not.toHaveBeenCalled();

    await user.click(
      dialog.getByRole('button', {
        name: 'newsletter.subscribers.reAddConfirm',
      })
    );

    await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
    expect(added.mock.calls[0][0]).toStrictEqual({
      listId: 'list-1',
      userId: 'user-2',
      force: true,
    });
  });

  it('adds nobody when the question about an unsubscribed person is cancelled', async () => {
    const { user } = renderList({
      existing: subscriberFixture({
        status: NewsletterSubscriberStatus.Unsubscribed,
        unsubscribedAt: '2026-03-01T00:00:00.000Z',
      }),
    });

    await loaded();
    await addCarla(user);

    const dialog = within(
      await screen.findByRole('dialog', {
        name: 'newsletter.subscribers.reAddTitle',
      })
    );

    await user.click(dialog.getByRole('button', { name: 'cancel' }));

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    );
    expect(added).not.toHaveBeenCalled();
  });

  it('reports a person who could not be added', async () => {
    const { user } = renderList({
      addErrors: [{ message: 'Something went wrong' }],
    });

    await loaded();
    await addCarla(user);

    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
  });

  it('offers to add again only the people who unsubscribed, after asking', async () => {
    const { user } = renderList();

    await loaded();

    expect(
      rowOf('anna@example.com').queryByRole('button', {
        name: 'newsletter.subscribers.reAdd',
      })
    ).not.toBeInTheDocument();

    await user.click(
      rowOf('ben@example.com').getByRole('button', {
        name: 'newsletter.subscribers.reAdd',
      })
    );

    const dialog = within(
      await screen.findByRole('dialog', {
        name: 'newsletter.subscribers.reAddTitle',
      })
    );

    await user.click(
      dialog.getByRole('button', {
        name: 'newsletter.subscribers.reAddConfirm',
      })
    );

    await waitFor(() => expect(added).toHaveBeenCalledTimes(1));
    expect(added.mock.calls[0][0]).toStrictEqual({
      listId: 'list-1',
      userId: 'user-3',
      force: true,
    });
  });

  it('removes a person', async () => {
    const { user } = renderList();

    await loaded();

    expect(
      rowOf('ben@example.com').queryByRole('button', {
        name: 'newsletter.subscribers.remove',
      })
    ).not.toBeInTheDocument();

    await user.click(
      rowOf('anna@example.com').getByRole('button', {
        name: 'newsletter.subscribers.remove',
      })
    );

    await waitFor(() => expect(removed).toHaveBeenCalledTimes(1));
    expect(removed.mock.calls[0][0]).toStrictEqual({
      listId: 'list-1',
      userId: 'user-1',
    });
    expect(
      await screen.findByText('newsletter.subscribers.removed')
    ).toBeInTheDocument();
  });

  it('only shows the people to someone who may not change them', async () => {
    renderList({ session: sessionWith(CanGetNewsletterSubscribers.id) });

    await loaded();

    expect(
      screen.queryByRole('button', { name: 'newsletter.subscribers.add' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'newsletter.subscribers.remove' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'newsletter.subscribers.reAdd' })
    ).not.toBeInTheDocument();
  });
});
