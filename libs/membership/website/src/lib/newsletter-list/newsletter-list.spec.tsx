import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  mockMyNewsletterList,
  renderWithProviders,
} from '@wepublish/mocks/website';
import {
  FullMyNewsletterListFragment,
  NewsletterListUserStatus,
} from '@wepublish/website/api';
import { BuilderNewsletterListProps } from '@wepublish/website/builder';
import { t } from 'i18next';

import { NewsletterList } from './newsletter-list';

const subscribed = mockMyNewsletterList({
  id: 'morning',
  name: 'Morgenbriefing',
  description: 'Jeden Morgen die wichtigsten Geschichten aus der Stadt.',
});

const notSubscribed = mockMyNewsletterList({
  id: 'culture',
  name: 'Kulturtipps',
  status: NewsletterListUserStatus.NotSubscribed,
});

const pending = mockMyNewsletterList({
  id: 'weekly',
  name: 'Wochenrückblick',
  status: NewsletterListUserStatus.Pending,
});

const locked = mockMyNewsletterList({
  id: 'insider',
  name: 'Insider',
  lockedText: 'Blick hinter die Kulissen – exklusiv für Mitglieder.',
  lockedLinkUrl: '/abo',
  status: NewsletterListUserStatus.Locked,
});

const paused = mockMyNewsletterList({
  ...locked,
  id: 'insider-paused',
  name: 'Insider Paused',
  status: NewsletterListUserStatus.Paused,
});

const lockedWithoutLink = mockMyNewsletterList({
  id: 'insider-plain',
  name: 'Insider Plus',
  status: NewsletterListUserStatus.Locked,
});

const renderList = (
  lists: FullMyNewsletterListFragment[] | undefined,
  props: Partial<BuilderNewsletterListProps> = {}
) => {
  const onSubscribe = vi.fn<BuilderNewsletterListProps['onSubscribe']>(
    async () => undefined
  );
  const onUnsubscribe = vi.fn<BuilderNewsletterListProps['onUnsubscribe']>(
    async () => undefined
  );

  renderWithProviders(
    <NewsletterList
      data={lists && { __typename: 'Query', myNewsletterLists: lists }}
      loading={false}
      error={undefined}
      subscribeUrl="/mitmachen"
      onSubscribe={onSubscribe}
      onUnsubscribe={onUnsubscribe}
      {...props}
    />
  );

  return { onSubscribe, onUnsubscribe, user: userEvent.setup() };
};

const subscribeLink = () =>
  screen.getByRole('link', { name: t('newsletter.subscribeToUnlock') });

describe('NewsletterList', () => {
  it('lists every newsletter by name', () => {
    renderList([subscribed, notSubscribed, pending, locked]);

    expect(screen.getAllByRole('switch')).toHaveLength(4);
    expect(screen.getByText('Morgenbriefing')).toBeInTheDocument();
    expect(screen.getByText('Kulturtipps')).toBeInTheDocument();
    expect(screen.getByText('Wochenrückblick')).toBeInTheDocument();
    expect(screen.getByText('Insider')).toBeInTheDocument();
  });

  it('shows the description of a newsletter', () => {
    renderList([subscribed]);

    expect(
      screen.getByText(
        'Jeden Morgen die wichtigsten Geschichten aus der Stadt.'
      )
    ).toBeInTheDocument();
  });

  it('renders no newsletter while loading or without any', () => {
    renderList(undefined, { loading: true });
    renderList([]);

    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('subscribes when the switch of a list is turned on', async () => {
    const { onSubscribe, user } = renderList([notSubscribed]);

    const toggle = screen.getByRole('switch', { name: 'Kulturtipps' });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    expect(onSubscribe).toHaveBeenCalledWith('culture');
  });

  it('unsubscribes when the switch of a list is turned off', async () => {
    const { onUnsubscribe, user } = renderList([subscribed]);

    const toggle = screen.getByRole('switch', { name: 'Morgenbriefing' });
    expect(toggle).toBeChecked();

    await user.click(toggle);

    expect(onUnsubscribe).toHaveBeenCalledWith('morning');
  });

  it('asks to confirm a pending sign-up and can resend the mail', async () => {
    const { onSubscribe, user } = renderList([pending]);

    expect(
      screen.getByText(t('newsletter.pendingConfirmation'))
    ).toBeInTheDocument();
    expect(
      screen.getByRole('switch', { name: 'Wochenrückblick' })
    ).toBeChecked();

    await user.click(
      screen.getByRole('button', { name: t('newsletter.resendConfirmation') })
    );

    expect(onSubscribe).toHaveBeenCalledWith('weekly');
  });

  it('lets a paused sign-up be cancelled and promotes the subscription', async () => {
    const { onUnsubscribe, user } = renderList([paused]);

    const toggle = screen.getByRole('switch', { name: 'Insider Paused' });
    expect(toggle).toBeChecked();
    expect(toggle).toBeEnabled();
    expect(screen.getByText(t('newsletter.pausedNotice'))).toBeInTheDocument();
    expect(subscribeLink()).toHaveAttribute('href', '/abo');

    await user.click(toggle);

    expect(onUnsubscribe).toHaveBeenCalledWith('insider-paused');
  });

  it('greys out a locked list with its promotion and subscribe link', () => {
    renderList([locked]);

    expect(screen.getByRole('switch', { name: 'Insider' })).toBeDisabled();
    expect(
      screen.getByText('Blick hinter die Kulissen – exklusiv für Mitglieder.')
    ).toBeInTheDocument();
    expect(subscribeLink()).toHaveAttribute('href', '/abo');
  });

  it('falls back to the default promotion and subscribe page', () => {
    renderList([lockedWithoutLink]);

    expect(screen.getByText(t('newsletter.lockedDefault'))).toBeInTheDocument();
    expect(subscribeLink()).toHaveAttribute('href', '/mitmachen');
  });

  it('shows why the lists could not be loaded', () => {
    renderList(undefined, { error: new Error('Something went wrong.') });

    expect(screen.getByText('Something went wrong.')).toBeInTheDocument();
  });

  it('shows why a sign-up failed and lets the reader try again', async () => {
    const { onSubscribe, user } = renderList([notSubscribed]);
    onSubscribe.mockRejectedValueOnce(new Error('Not allowed.'));

    const toggle = screen.getByRole('switch', { name: 'Kulturtipps' });
    await user.click(toggle);

    expect(await screen.findByText('Not allowed.')).toBeInTheDocument();
    await waitFor(() => expect(toggle).toBeEnabled());
  });
});
