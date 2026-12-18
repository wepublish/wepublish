import type { Mock } from 'vitest';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useQuery } from '@apollo/client/react';
import { ReactivateSubscriptionDocument } from '@wepublish/editor/api';

import { SubscriptionList } from './subscriptionList';

const { mutationFor, enabledFeatures } = vi.hoisted(() => {
  const mutations = new Map<unknown, Mock>();

  return {
    enabledFeatures: new Set<string>(),
    mutationFor: (document: unknown) => {
      if (!mutations.has(document)) {
        mutations.set(
          document,
          vi.fn(async () => ({ data: {} }))
        );
      }

      return mutations.get(document) as Mock;
    },
  };
});

// Partial mock: the list also renders components that use other Apollo hooks.
vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(),
  useLazyQuery: () => [vi.fn(), { loading: false }],
  useMutation: (document: unknown) => [
    mutationFor(document),
    { loading: false },
  ],
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}));

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/ui/editor')>()),
  // The permission wrappers would otherwise need an authenticated session.
  createCheckedPermissionComponent: () => (component: unknown) => component,
  PermissionControl: ({ children }: { children: React.ReactNode }) => children,
  useAuthorisation: () => true,
  useFeature: (feature: string) => enabledFeatures.has(feature),
}));

const mockedUseQuery = useQuery as unknown as Mock;

const subscription = {
  id: 'subscription-1',
  createdAt: '2026-01-02T10:00:00.000Z',
  modifiedAt: '2026-09-28T15:30:00.000Z',
  user: { id: 'user-1', name: 'Muster', firstName: 'Max' },
  memberPlan: { id: 'plan-1', name: 'Yearly' },
  deactivation: null,
};

const deactivatedSubscription = {
  ...subscription,
  id: 'subscription-2',
  deactivation: { date: '2026-02-01T10:00:00.000Z', reason: 'none' },
};

const mockSubscriptions = (nodes: unknown[]) =>
  mockedUseQuery.mockReturnValue({
    data: {
      subscriptions: {
        nodes,
        totalCount: nodes.length,
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
    },
    refetch: vi.fn(),
    loading: false,
  });

const theme = createTheme({ cssVariables: true });

const renderList = () =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <SubscriptionList />
      </MemoryRouter>
    </ThemeProvider>
  );

beforeEach(() => {
  enabledFeatures.clear();
  localStorage.clear();
  mockedUseQuery.mockReset();
  mutationFor(ReactivateSubscriptionDocument).mockClear();
});

describe('SubscriptionList', () => {
  describe('first printed issue', () => {
    const issue = (label: string) => ({
      id: label,
      label,
      issueDate: '2026-11-01',
    });
    const withFirstIssues = [
      {
        ...subscription,
        firstPrintIssue: { issue: issue('#117'), after: null },
      },
      {
        ...subscription,
        id: 'subscription-3',
        // the issue it starts with is not created yet
        firstPrintIssue: { issue: null, after: issue('#118') },
      },
      { ...subscription, id: 'subscription-4', firstPrintIssue: null },
      {
        ...subscription,
        id: 'subscription-5',
        // a start day set ahead of every issue there is
        firstPrintIssue: null,
        firstPrintIssueFrom: '2027-06-01T00:00:00.000Z',
      },
    ];

    it('names the issue each subscription starts with, with the print export on', async () => {
      enabledFeatures.add('print-export');
      mockSubscriptions(withFirstIssues);
      renderList();

      expect(
        await screen.findByText('subscriptionList.overview.firstPrintIssue')
      ).toBeTruthy();
      expect(screen.getByText('#117')).toBeTruthy();
      expect(
        screen.getByText('subscriptionList.overview.firstPrintIssueAfter')
      ).toBeTruthy();
      expect(
        screen.getAllByText('subscriptionList.overview.firstPrintIssueFromDay')
      ).toHaveLength(1);
    });

    it('has no such column without the print export', async () => {
      mockSubscriptions(withFirstIssues);
      renderList();

      expect(await screen.findAllByTestId('deleteSubscription')).toHaveLength(
        4
      );
      expect(
        screen.queryByText('subscriptionList.overview.firstPrintIssue')
      ).toBeNull();
      expect(screen.queryByText('#117')).toBeNull();
    });
  });

  it('clears the filter without rebuilding its fields', () => {
    mockSubscriptions([subscription]);
    renderList();

    fireEvent.click(
      screen.getByRole('button', { name: /filterableList.filter.label/ })
    );

    const autoRenew = screen.getByRole('combobox', {
      name: 'userSubscriptionEdit.autoRenew',
    });
    fireEvent.change(
      screen.getByRole('textbox', { name: 'userSubscriptionEdit.startsAt' }),
      { target: { value: '01.01.2026 - 31.01.2026' } }
    );

    fireEvent.click(
      screen.getByRole('button', { name: 'filterableList.filter.reset' })
    );

    expect(
      screen.getByRole('combobox', { name: 'userSubscriptionEdit.autoRenew' })
    ).toBe(autoRenew);
  });

  it('offers no reactivation for a running subscription', async () => {
    mockSubscriptions([subscription]);
    renderList();

    expect(await screen.findByTestId('deleteSubscription')).toBeTruthy();
    expect(screen.queryByTestId('reactivateSubscription')).toBeNull();
  });

  it('keeps the delete action in place whether or not it can reactivate', async () => {
    mockSubscriptions([subscription, deactivatedSubscription]);
    renderList();

    const [running, deactivated] = await screen.findAllByTestId(
      'subscriptionActions'
    );

    for (const cell of [running, deactivated]) {
      expect(getComputedStyle(cell).gridTemplateColumns).toBe('repeat(2, 1fr)');
      expect(cell.children[0]).toContainElement(
        cell.querySelector('[data-testid="deleteSubscription"]')
      );
    }

    expect(deactivated.children[1]).toContainElement(
      screen.getByTestId('reactivateSubscription')
    );
  });

  it('marks a deactivated subscription next to its member plan', async () => {
    mockSubscriptions([deactivatedSubscription]);
    renderList();

    const memberPlanCell = (await screen.findByText('Yearly')).parentElement;

    expect(
      memberPlanCell?.querySelector('[data-testid="deactivationIcon"]')
    ).toBeTruthy();
  });

  it('reactivates a deactivated subscription after confirmation', async () => {
    mockSubscriptions([deactivatedSubscription]);
    renderList();

    fireEvent.click(await screen.findByTestId('reactivateSubscription'));

    const reactivate = mutationFor(ReactivateSubscriptionDocument);
    expect(reactivate).not.toHaveBeenCalled();

    fireEvent.click(
      await screen.findByText('userSubscriptionEdit.reactivation.confirm')
    );

    expect(reactivate).toHaveBeenCalledWith({
      variables: { id: 'subscription-2' },
    });
  });
});
