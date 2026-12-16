import { screen, waitFor } from '@testing-library/react';
import {
  type CreateNewsletterListMutationVariables,
  NewsletterListLockedDisplay,
} from '@wepublish/editor/api';
import {
  formSectionOf,
  getFieldByLabel,
  memberPlanFixture,
  memberPlanListMock,
  queryFieldByLabel,
  renderFormRoutes,
} from '@wepublish/form/editor/testing';
import {
  CanCreateNewsletterList,
  CanGetNewsletterLists,
} from '@wepublish/permissions';
import { AuthContext, type AuthContextState } from '@wepublish/ui/editor';
import type { GraphQLFormattedError } from 'graphql';
import type { ReactNode } from 'react';

import {
  createNewsletterListMock,
  sessionWith,
} from '../../testing/newsletter-mocks';
import {
  NewsletterListCreateForm,
  NewsletterListCreateView,
} from './newsletter-list-create-view';

const sent =
  vi.fn<(variables: CreateNewsletterListMutationVariables) => void>();

const monthly = memberPlanFixture('plan-monthly', 'Monatsabo');

const slugTaken: GraphQLFormattedError[] = [
  {
    message:
      'Unique constraint failed on the constraint: `newsletter_lists_slug_key`',
  },
];

type RenderOptions = {
  session?: AuthContextState;
  errors?: GraphQLFormattedError[];
};

const renderCreate = ({
  session = sessionWith(CanGetNewsletterLists.id, CanCreateNewsletterList.id),
  errors,
}: RenderOptions = {}) =>
  renderFormRoutes(
    { '/newsletters/create': <NewsletterListCreateView /> },
    {
      route: '/newsletters/create',
      mocks: [
        createNewsletterListMock(sent, errors),
        memberPlanListMock([monthly]),
      ],
      wrapper: ({ children }: { children: ReactNode }) => (
        <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
      ),
    }
  );

const name = () => getFieldByLabel(/^newsletter\.form\.name/);
const slug = () => getFieldByLabel(/^newsletter\.form\.slug/);
const checkbox = (label: string) =>
  screen.getByRole('checkbox', { name: new RegExp(`^${label}`) });
const requiresSubscription = () =>
  checkbox('newsletter\\.form\\.requiresSubscription');
const memberPlans = () => getFieldByLabel(/^newsletter\.form\.memberPlans/);
const save = () => screen.getByTestId('saveButton');

const publicList = {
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

type User = ReturnType<typeof renderCreate>['user'];

const fillIn = async (user: User) => {
  await user.type(name(), 'Morgenbriefing');
  await user.type(slug(), 'morgenbriefing');
};

beforeEach(() => {
  sent.mockClear();
});

describe('NewsletterListCreateView', () => {
  it('is memoised by the React Compiler', () => {
    expect(NewsletterListCreateForm.toString()).toMatch(/\$\[\d+\]/);
  });

  it('shows the create title, a back link to the lists and both save buttons', () => {
    const { currentPath } = renderCreate();

    expect(screen.getByText('newsletter.form.createTitle')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'back' })).toHaveAttribute(
      'href',
      '/newsletters'
    );
    expect(save()).toBeInTheDocument();
    expect(screen.getByTestId('saveAndCloseButton')).toBeInTheDocument();
    expect(currentPath()).toBe('/newsletters/create');
  });

  it('starts as an active public list that adds new subscribers automatically', () => {
    renderCreate();

    expect(name()).toHaveValue('');
    expect(slug()).toHaveValue('');
    expect(checkbox('newsletter\\.form\\.active')).toBeChecked();
    expect(requiresSubscription()).not.toBeChecked();
    expect(
      formSectionOf('newsletter.form.general').getByRole('checkbox', {
        name: /^newsletter\.form\.active/,
      })
    ).toBeInTheDocument();
  });

  it('keeps the subscriber-only settings away from a public list', () => {
    renderCreate();

    expect(
      screen.queryByRole('checkbox', {
        name: /^newsletter\.form\.anyMemberPlan/,
      })
    ).not.toBeInTheDocument();
    expect(
      queryFieldByLabel(/^newsletter\.form\.memberPlans/)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('checkbox', {
        name: /^newsletter\.form\.autoSubscribe/,
      })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'newsletter.form.lockedDisplay' })
    ).not.toBeInTheDocument();
  });

  it('offers plans, automatic adding and the display for people without a subscription on a subscriber-only list', async () => {
    const { user } = renderCreate();

    await user.click(requiresSubscription());

    const access = formSectionOf('newsletter.form.access');

    expect(
      access.getByRole('checkbox', { name: /^newsletter\.form\.anyMemberPlan/ })
    ).not.toBeChecked();
    expect(memberPlans()).toBeEnabled();
    expect(
      access.getByRole('checkbox', { name: /^newsletter\.form\.autoSubscribe/ })
    ).toBeChecked();

    const locked = formSectionOf('newsletter.form.lockedDisplay');

    expect(
      locked.getByRole('radio', {
        name: 'newsletter.form.lockedDisplayOptions.teaser',
      })
    ).toBeChecked();
    expect(
      getFieldByLabel(/^newsletter\.form\.lockedText/)
    ).toBeInTheDocument();
    expect(getFieldByLabel(/^newsletter\.form\.lockedLinkUrl/)).toHaveAttribute(
      'placeholder',
      'newsletter.form.lockedLinkUrlPlaceholder'
    );
  });

  it('drops the promotion fields once people without a subscription do not see the list', async () => {
    const { user } = renderCreate();

    await user.click(requiresSubscription());
    await user.click(
      screen.getByRole('radio', {
        name: 'newsletter.form.lockedDisplayOptions.hidden',
      })
    );

    expect(
      queryFieldByLabel(/^newsletter\.form\.lockedText/)
    ).not.toBeInTheDocument();
    expect(
      queryFieldByLabel(/^newsletter\.form\.lockedLinkUrl/)
    ).not.toBeInTheDocument();
  });

  it('locks the plan picker while any active subscription qualifies', async () => {
    const { user } = renderCreate();

    await user.click(requiresSubscription());
    await user.click(checkbox('newsletter\\.form\\.anyMemberPlan'));

    await waitFor(() => expect(memberPlans()).toBeDisabled());
  });

  it('creates a public list and opens it for editing', async () => {
    const { user, currentPath } = renderCreate();

    await fillIn(user);
    await user.click(save());

    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(sent.mock.calls[0][0]).toStrictEqual(publicList);
    expect(await screen.findByText('toast.createdSuccess')).toBeInTheDocument();
    await waitFor(() =>
      expect(currentPath()).toBe('/newsletters/edit/list-new')
    );
  });

  it('goes back to the lists after save and close', async () => {
    const { user, currentPath } = renderCreate();

    await fillIn(user);
    await user.click(screen.getByTestId('saveAndCloseButton'));

    await waitFor(() => expect(currentPath()).toBe('/newsletters'));
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('requires name and slug and sends nothing without them', async () => {
    const { user, currentPath } = renderCreate();

    await user.click(save());

    await waitFor(() =>
      expect(name()).toHaveAccessibleDescription('form.errors.required')
    );
    expect(slug()).toHaveAccessibleDescription('form.errors.required');
    expect(sent).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/newsletters/create');
  });

  it('refuses a subscriber-only list without a member plan', async () => {
    const { user, currentPath } = renderCreate();

    await fillIn(user);
    await user.click(requiresSubscription());
    await user.click(save());

    await waitFor(() =>
      expect(memberPlans()).toHaveAccessibleDescription(
        'newsletter.form.memberPlansRequired'
      )
    );
    expect(memberPlans()).toHaveAttribute('aria-invalid', 'true');
    expect(sent).not.toHaveBeenCalled();
    expect(currentPath()).toBe('/newsletters/create');
  });

  it('creates a subscriber-only list for any active subscription', async () => {
    const { user } = renderCreate();

    await fillIn(user);
    await user.click(requiresSubscription());
    await user.click(checkbox('newsletter\\.form\\.anyMemberPlan'));
    await user.click(save());

    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(sent.mock.calls[0][0]).toStrictEqual({
      ...publicList,
      requiresSubscription: true,
      anyMemberPlan: true,
    });
  });

  it('creates a subscriber-only list for the chosen plan with its promotion', async () => {
    const { user } = renderCreate();

    await fillIn(user);
    await user.click(requiresSubscription());
    await user.click(memberPlans());
    await user.click(await screen.findByRole('option', { name: 'Monatsabo' }));
    await user.type(
      getFieldByLabel(/^newsletter\.form\.lockedText/),
      'Nur für Abonnent:innen'
    );
    await user.type(
      getFieldByLabel(/^newsletter\.form\.lockedLinkUrl/),
      '/abo'
    );
    await user.click(save());

    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
    expect(sent.mock.calls[0][0]).toStrictEqual({
      ...publicList,
      requiresSubscription: true,
      memberPlanIds: ['plan-monthly'],
      lockedText: 'Nur für Abonnent:innen',
      lockedLinkUrl: '/abo',
    });
  });

  it('shows a taken slug at the slug field and stays on the page', async () => {
    const { user, currentPath } = renderCreate({ errors: slugTaken });

    await fillIn(user);
    await user.click(save());

    await waitFor(() =>
      expect(slug()).toHaveAccessibleDescription('newsletter.form.slugTaken')
    );
    expect(currentPath()).toBe('/newsletters/create');
  });

  it('turns away someone who may not create lists', () => {
    renderCreate({ session: sessionWith(CanGetNewsletterLists.id) });

    expect(screen.getByText('permissions.noAccess')).toBeInTheDocument();
    expect(
      queryFieldByLabel(/^newsletter\.form\.name/)
    ).not.toBeInTheDocument();
  });
});
