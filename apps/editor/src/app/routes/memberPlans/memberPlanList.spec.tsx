import { gql, InMemoryCache } from '@apollo/client';
import { useMutation, useQuery } from '@apollo/client/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DeleteMemberPlanDocument,
  MemberPlanSort,
  SortOrder,
} from '@wepublish/editor/api';
import { enqueueSnackbar } from '@wepublish/ui/editor';
import { MemoryRouter } from 'react-router-dom';
import type { Mock } from 'vitest';

import { MemberPlanList } from './memberPlanList';

// Partial mock: the list also renders components that use other Apollo hooks.
const theme = createTheme({ cssVariables: true });
vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(),
  useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
}));

vi.mock('@wepublish/ui/editor', async importOriginal => ({
  ...(await importOriginal<typeof import('@wepublish/ui/editor')>()),
  enqueueSnackbar: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ?
        `${key}:${Object.values(options)
          .map(value =>
            value instanceof Date ? value.toISOString() : String(value)
          )
          .join(',')}`
      : key,
    i18n: { language: 'en' },
  }),
}));

const mockedUseQuery = useQuery as unknown as Mock;
const mockedUseMutation = useMutation as unknown as Mock;

const plan = {
  id: 'plan-1',
  name: 'Yearly',
  slug: 'yearly',
  active: true,
  tags: [],
  createdAt: '2026-01-02T10:00:00.000Z',
  modifiedAt: '2026-09-28T15:30:00.000Z',
  availablePaymentMethods: [],
};

const lastVariables = () => mockedUseQuery.mock.calls.at(-1)?.[1]?.variables;

const renderList = () =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <MemberPlanList />
      </MemoryRouter>
    </ThemeProvider>
  );

beforeEach(() => {
  localStorage.clear();
  mockedUseQuery.mockReset();
  mockedUseQuery.mockReturnValue({
    data: {
      memberPlans: {
        nodes: [plan],
        totalCount: 1,
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      },
    },
    loading: false,
    refetch: vi.fn().mockResolvedValue({}),
  });
  mockedUseMutation.mockReset();
  mockedUseMutation.mockImplementation(() => [vi.fn(), { loading: false }]);
});

const mockDelete = (mutate: Mock) =>
  mockedUseMutation.mockImplementation(document =>
    document === DeleteMemberPlanDocument ?
      [mutate, { loading: false }]
    : [vi.fn(), { loading: false }]
  );

const confirmDelete = async () => {
  fireEvent.click(await screen.findByLabelText('delete'));
  fireEvent.click(await screen.findByText('confirm'));
};

describe('MemberPlanList', () => {
  it('lists the most recently edited plans first by default', () => {
    renderList();

    expect(lastVariables()).toEqual(
      expect.objectContaining({
        sort: MemberPlanSort.ModifiedAt,
        order: SortOrder.Descending,
      })
    );
  });

  it('shows when each plan was created and last edited', async () => {
    renderList();

    expect(
      await screen.findByText(
        'memberPlanList.createdAt:2026-01-02T10:00:00.000Z'
      )
    ).toBeTruthy();
    expect(
      screen.getByText('memberPlanList.modifiedAt:2026-09-28T15:30:00.000Z')
    ).toBeTruthy();
  });

  it('sorts by creation date when that column is chosen', async () => {
    renderList();

    fireEvent.click(await screen.findByText('memberPlanList.created'));

    expect(lastVariables()).toEqual(
      expect.objectContaining({ sort: MemberPlanSort.CreatedAt })
    );
  });

  it('tells the editor why a plan could not be deleted', () => {
    renderList();

    const [, options] = mockedUseMutation.mock.calls.find(
      ([document]) => document === DeleteMemberPlanDocument
    )!;
    options.onError(new Error('The plan still has sold gift codes'));

    expect(enqueueSnackbar).toHaveBeenCalledWith(
      expect.stringContaining('The plan still has sold gift codes'),
      expect.objectContaining({ variant: 'error' })
    );
  });

  it('closes the confirmation once the plan is deleted', async () => {
    mockDelete(vi.fn().mockResolvedValue({ data: { deleteMemberPlan: plan } }));
    renderList();

    await confirmDelete();

    await waitFor(() =>
      expect(screen.queryByText('memberPlanList.deleteModalTitle')).toBeNull()
    );
  });

  // Confirming again would delete a plan that may already be gone.
  it('closes the confirmation and reloads the list when the delete failed', async () => {
    mockDelete(vi.fn().mockRejectedValue(new Error('Something went wrong')));
    renderList();

    await confirmDelete();

    await waitFor(() =>
      expect(screen.queryByText('memberPlanList.deleteModalTitle')).toBeNull()
    );
    expect(
      mockedUseQuery.mock.results.at(-1)?.value.refetch
    ).toHaveBeenCalled();
  });

  // A failed reload has nobody to report to: left alone it is an unhandled rejection.
  it('takes care of a reload that fails too', async () => {
    const handleFailure = vi.fn();
    const refetch = vi.fn(() => ({ catch: handleFailure }));
    mockedUseQuery.mockReturnValue({
      data: {
        memberPlans: {
          nodes: [plan],
          totalCount: 1,
          pageInfo: { hasNextPage: false, hasPreviousPage: false },
        },
      },
      loading: false,
      refetch,
    });
    mockDelete(vi.fn().mockRejectedValue(new Error('Something went wrong')));
    renderList();

    await confirmDelete();

    await waitFor(() => expect(handleFailure).toHaveBeenCalled());
  });

  it('removes the deleted plan from the list whatever its sort order', async () => {
    const mutate = vi.fn().mockResolvedValue({});
    mockDelete(mutate);
    renderList();

    await confirmDelete();
    await waitFor(() => expect(mutate).toHaveBeenCalled());

    const cache = new InMemoryCache();
    const list = gql`
      query List($sort: String) {
        memberPlans(sort: $sort) {
          nodes {
            id
          }
        }
      }
    `;
    const nodes = [
      { __typename: 'MemberPlan', id: 'plan-1' },
      { __typename: 'MemberPlan', id: 'plan-2' },
    ];
    for (const sort of ['CreatedAt', 'ModifiedAt']) {
      cache.writeQuery({
        query: list,
        variables: { sort },
        data: { memberPlans: { __typename: 'MemberPlanConnection', nodes } },
      });
    }

    mutate.mock.calls[0][0].update(cache, {
      data: { deleteMemberPlan: { __typename: 'MemberPlan', id: 'plan-1' } },
    });

    for (const sort of ['CreatedAt', 'ModifiedAt']) {
      expect(
        cache
          .readQuery<{ memberPlans: { nodes: { id: string }[] } }>({
            query: list,
            variables: { sort },
          })
          ?.memberPlans.nodes.map(({ id }) => id)
      ).toEqual(['plan-2']);
    }
  });
});
