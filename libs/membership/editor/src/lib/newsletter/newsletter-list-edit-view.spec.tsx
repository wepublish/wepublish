import { screen, waitFor, within } from '@testing-library/react';
import {
  type FullNewsletterListFragment,
  NewsletterListLockedDisplay,
  type UpdateNewsletterListMutationVariables,
} from '@wepublish/editor/api';
import {
  getFieldByLabel,
  memberPlanFixture,
  memberPlanListMock,
  queryFieldByLabel,
  renderFormRoutes,
} from '@wepublish/form/editor/testing';
import {
  CanGetNewsletterLists,
  CanGetNewsletterSubscribers,
  CanUpdateNewsletterList,
  CanUpdateNewsletterSubscribers,
} from '@wepublish/permissions';
import { AuthContext, type AuthContextState } from '@wepublish/ui/editor';
import type { GraphQLFormattedError } from 'graphql';
import i18next from 'i18next';
import type { ReactNode } from 'react';
import { I18nextProvider } from 'react-i18next';

import {
  backfillNewsletterListMock,
  newsletterListFixture,
  newsletterListMock,
  newsletterSubscriberCountsMock,
  newsletterSubscribersMock,
  sessionWith,
  subscriberFixture,
  updateNewsletterListMock,
} from '../../testing/newsletter-mocks';
import { NewsletterListBackfill } from './newsletter-list-backfill';
import {
  NewsletterListEditForm,
  NewsletterListEditView,
} from './newsletter-list-edit-view';

const i18n = i18next.createInstance();

void i18n.init({
  lng: 'en',
  initImmediate: false,
  interpolation: { escapeValue: false },
  resources: {
    en: {
      translation: {
        newsletter: {
          form: { editTitle: 'Newsletter list «{{list}}»' },
          backfill: { success: '{{count}} people added' },
        },
      },
    },
  },
});

const sent =
  vi.fn<(variables: UpdateNewsletterListMutationVariables) => void>();
const backfilled = vi.fn<(id: string) => void>();

const monthly = memberPlanFixture('plan-monthly', 'Monatsabo');

const publicList = newsletterListFixture();

const subscriberOnlyList = newsletterListFixture({
  requiresSubscription: true,
  autoSubscribe: false,
  lockedText: 'Nur für Abonnent:innen',
  memberPlans: [
    { __typename: 'MemberPlan', id: 'plan-monthly', name: 'Monatsabo' },
  ],
});

const everyone = sessionWith(
  CanGetNewsletterLists.id,
  CanUpdateNewsletterList.id,
  CanGetNewsletterSubscribers.id,
  CanUpdateNewsletterSubscribers.id
);

const notSubscriberOnly: GraphQLFormattedError[] = [
  { message: 'Only a subscriber-only list can be backfilled.' },
];

type RenderOptions = {
  stored?: FullNewsletterListFragment;
  session?: AuthContextState;
  backfillErrors?: GraphQLFormattedError[];
};

const renderEdit = ({
  stored = publicList,
  session = everyone,
  backfillErrors,
}: RenderOptions = {}) =>
  renderFormRoutes(
    { '/newsletters/edit/:id': <NewsletterListEditView /> },
    {
      route: `/newsletters/edit/${stored.id}`,
      mocks: [
        newsletterListMock(stored),
        updateNewsletterListMock(sent, stored),
        backfillNewsletterListMock(backfilled, 3, backfillErrors),
        memberPlanListMock([monthly]),
        newsletterSubscribersMock([subscriberFixture()]),
        newsletterSubscriberCountsMock({ subscribed: 1 }),
      ],
      wrapper: ({ children }: { children: ReactNode }) => (
        <I18nextProvider i18n={i18n}>
          <AuthContext.Provider value={session}>
            {children}
          </AuthContext.Provider>
        </I18nextProvider>
      ),
    }
  );

type User = ReturnType<typeof renderEdit>['user'];

const name = () => getFieldByLabel(/^newsletter\.form\.name/);
const memberPlans = () => getFieldByLabel(/^newsletter\.form\.memberPlans/);
const requiresSubscription = () =>
  screen.getByRole('checkbox', {
    name: /^newsletter\.form\.requiresSubscription/,
  });
const save = () => screen.getByTestId('saveButton');
const tab = (label: string) => screen.getByRole('tab', { name: label });
const backfillButton = () =>
  screen.getByRole('button', { name: 'newsletter.backfill.button' });

const loaded = async () =>
  waitFor(() => expect(name()).toHaveValue('Morgenbriefing'));

const rename = async (user: User, value: string) => {
  await user.clear(name());
  await user.type(name(), value);
};

const storedVariables = {
  id: 'list-1',
  name: 'Morgenbriefing',
  slug: 'morgenbriefing',
  description: null,
  active: true,
  requiresSubscription: false,
  anyMemberPlan: false,
  memberPlanIds: [],
  autoSubscribe: true,
  lockedDisplay: NewsletterListLockedDisplay.Teaser,
  lockedText: null,
  lockedLinkUrl: null,
};

beforeEach(() => {
  sent.mockClear();
  backfilled.mockClear();
});

describe('NewsletterListEditView', () => {
  it('is memoised by the React Compiler', () => {
    expect(NewsletterListEditForm.toString()).toMatch(/\$\[\d+\]/);
    expect(NewsletterListBackfill.toString()).toMatch(/\$\[\d+\]/);
  });

  it('loads the stored list and names it in the title', async () => {
    renderEdit();

    await loaded();

    expect(getFieldByLabel(/^newsletter\.form\.slug/)).toHaveValue(
      'morgenbriefing'
    );
    expect(
      screen.getByRole('heading', { name: 'Newsletter list «Morgenbriefing»' })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'back' })).toHaveAttribute(
      'href',
      '/newsletters'
    );
  });

  it('shows the plans and the promotion of a subscriber-only list', async () => {
    renderEdit({ stored: subscriberOnlyList });

    await loaded();

    expect(requiresSubscription()).toBeChecked();
    await waitFor(() =>
      expect(
        within(
          memberPlans().closest('.MuiAutocomplete-root') as HTMLElement
        ).getByText('Monatsabo')
      ).toBeInTheDocument()
    );
    expect(
      screen.getByRole('checkbox', { name: /^newsletter\.form\.autoSubscribe/ })
    ).not.toBeChecked();
    expect(getFieldByLabel(/^newsletter\.form\.lockedText/)).toHaveValue(
      'Nur für Abonnent:innen'
    );
  });

  it('saves the list and stays on it', async () => {
    const { user, currentPath } = renderEdit();

    await loaded();
    await rename(user, 'Abendbriefing');
    await user.click(save());

    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(sent.mock.calls[0][0]).toStrictEqual({
      ...storedVariables,
      name: 'Abendbriefing',
    });
    expect(currentPath()).toBe('/newsletters/edit/list-1');
  });

  it('sends the stored plans back unchanged', async () => {
    const { user } = renderEdit({ stored: subscriberOnlyList });

    await loaded();
    await rename(user, 'Abendbriefing');
    await user.click(save());

    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(sent.mock.calls[0][0]).toStrictEqual({
      ...storedVariables,
      name: 'Abendbriefing',
      requiresSubscription: true,
      autoSubscribe: false,
      memberPlanIds: ['plan-monthly'],
      lockedText: 'Nur für Abonnent:innen',
    });
  });

  it('goes back to the lists after save and close', async () => {
    const { user, currentPath } = renderEdit();

    await loaded();
    await rename(user, 'Abendbriefing');
    await user.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() => expect(currentPath()).toBe('/newsletters'));
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('refuses to make a list subscriber-only without a member plan', async () => {
    const { user, currentPath } = renderEdit();

    await loaded();
    await user.click(requiresSubscription());
    await user.click(save());

    await waitFor(() =>
      expect(memberPlans()).toHaveAccessibleDescription(
        'newsletter.form.memberPlansRequired'
      )
    );
    expect(sent).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/newsletters/edit/list-1');
  });

  it('only shows the list to someone who may not change it', async () => {
    renderEdit({ session: sessionWith(CanGetNewsletterLists.id) });

    await loaded();

    expect(screen.getByText('form.view.readOnly')).toBeInTheDocument();
    expect(name()).toBeDisabled();
    expect(screen.queryByTestId('saveButton')).not.toBeInTheDocument();
  });

  it('turns away someone who may not see newsletter lists', () => {
    renderEdit({ session: sessionWith(CanUpdateNewsletterList.id) });

    expect(screen.getByText('permissions.noAccess')).toBeInTheDocument();
    expect(
      queryFieldByLabel(/^newsletter\.form\.name/)
    ).not.toBeInTheDocument();
  });

  describe('tabs', () => {
    it('shows the subscribers in their own tab and keeps unsaved settings', async () => {
      const { user } = renderEdit();

      await loaded();
      await rename(user, 'Abendbriefing');

      expect(tab('newsletter.tabs.settings')).toHaveAttribute(
        'aria-selected',
        'true'
      );

      await user.click(tab('newsletter.tabs.subscribers'));

      expect(await screen.findByText('anna@example.com')).toBeInTheDocument();
      expect(screen.getByRole('tabpanel')).toHaveAccessibleName(
        'newsletter.tabs.subscribers'
      );
      expect(queryFieldByLabel(/^newsletter\.form\.name/)).not.toBeVisible();

      await user.click(tab('newsletter.tabs.settings'));

      expect(name()).toHaveValue('Abendbriefing');
    });

    it('marks the receiving column only for a subscriber-only list', async () => {
      const { user } = renderEdit({ stored: subscriberOnlyList });

      await loaded();
      await user.click(tab('newsletter.tabs.subscribers'));

      expect(
        await screen.findByRole('columnheader', {
          name: 'newsletter.subscribers.receiving',
        })
      ).toBeInTheDocument();
    });

    it('brings the settings back when a save fails on the subscribers tab', async () => {
      const { user } = renderEdit();

      await loaded();
      await user.clear(name());
      await user.click(tab('newsletter.tabs.subscribers'));
      await user.click(save());

      await waitFor(() =>
        expect(tab('newsletter.tabs.settings')).toHaveAttribute(
          'aria-selected',
          'true'
        )
      );
      expect(name()).toHaveAccessibleDescription('form.errors.required');
      expect(sent).not.toHaveBeenCalled();
    });

    it('has no tabs for someone who may not see the subscribers', async () => {
      renderEdit({
        session: sessionWith(
          CanGetNewsletterLists.id,
          CanUpdateNewsletterList.id
        ),
      });

      await loaded();

      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByText('anna@example.com')).not.toBeInTheDocument();
    });
  });

  describe('backfill', () => {
    it('adds the current subscribers after asking and reports how many', async () => {
      const { user } = renderEdit({ stored: subscriberOnlyList });

      await loaded();

      expect(
        screen.getByRole('region', { name: 'newsletter.backfill.title' })
      ).toBeInTheDocument();

      await user.click(backfillButton());

      const dialog = within(
        await screen.findByRole('dialog', {
          name: 'newsletter.backfill.confirmTitle',
        })
      );

      expect(
        dialog.getByText('newsletter.backfill.confirmBody')
      ).toBeInTheDocument();
      expect(backfilled).not.toHaveBeenCalled();

      await user.click(
        dialog.getByRole('button', { name: 'newsletter.backfill.confirm' })
      );

      await waitFor(() => expect(backfilled).toHaveBeenCalledWith('list-1'));
      expect(await screen.findByText('3 people added')).toBeInTheDocument();
      expect(sent).not.toHaveBeenCalled();
    });

    it('adds nobody when the question is cancelled', async () => {
      const { user } = renderEdit({ stored: subscriberOnlyList });

      await loaded();
      await user.click(backfillButton());
      await user.click(
        within(
          await screen.findByRole('dialog', {
            name: 'newsletter.backfill.confirmTitle',
          })
        ).getByRole('button', { name: 'cancel' })
      );

      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      );
      expect(backfilled).not.toHaveBeenCalled();
    });

    it('shows why the subscribers could not be added', async () => {
      const { user } = renderEdit({
        stored: subscriberOnlyList,
        backfillErrors: notSubscriberOnly,
      });

      await loaded();
      await user.click(backfillButton());
      await user.click(
        within(
          await screen.findByRole('dialog', {
            name: 'newsletter.backfill.confirmTitle',
          })
        ).getByRole('button', { name: 'newsletter.backfill.confirm' })
      );

      expect(
        await screen.findByText(
          'Only a subscriber-only list can be backfilled.'
        )
      ).toBeInTheDocument();
    });

    it('waits until the changes are saved', async () => {
      const { user } = renderEdit({ stored: subscriberOnlyList });

      await loaded();
      await rename(user, 'Abendbriefing');

      expect(backfillButton()).toBeDisabled();
      expect(backfillButton()).toHaveAccessibleDescription(
        'newsletter.backfill.saveFirst'
      );
    });

    it('is not offered for a public list', async () => {
      renderEdit();

      await loaded();

      expect(
        screen.queryByRole('region', { name: 'newsletter.backfill.title' })
      ).not.toBeInTheDocument();
    });

    it('is not offered to someone who may not change the subscribers', async () => {
      renderEdit({
        stored: subscriberOnlyList,
        session: sessionWith(
          CanGetNewsletterLists.id,
          CanUpdateNewsletterList.id,
          CanGetNewsletterSubscribers.id
        ),
      });

      await loaded();

      expect(
        screen.queryByRole('button', { name: 'newsletter.backfill.button' })
      ).not.toBeInTheDocument();
    });
  });
});
