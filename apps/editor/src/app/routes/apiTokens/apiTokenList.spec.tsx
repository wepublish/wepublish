import { useQuery } from '@apollo/client/react';
import { createTheme, ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  ApiTokenListDocument,
  ApiTokenStatus,
  UserListDocument,
} from '@wepublish/editor/api';
import {
  CanCreateApiToken,
  CanGetAllApiTokens,
  CanGetApiTokens,
  CanRevokeApiToken,
} from '@wepublish/permissions';
import { AuthContext } from '@wepublish/ui/editor';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { Mock } from 'vitest';

import { ApiTokenGenerateRoute } from './apiTokenGenerateRoute';
import { ApiTokenList } from './apiTokenList';

const theme = createTheme({ cssVariables: true });

vi.mock('@apollo/client/react', async importOriginal => ({
  ...(await importOriginal<typeof import('@apollo/client/react')>()),
  useQuery: vi.fn(),
  useMutation: () => [vi.fn(), { loading: false }],
  useApolloClient: () => ({ query: vi.fn() }),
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

const apiToken = {
  id: 'token-1',
  createdAt: '2026-01-02T10:00:00.000Z',
  modifiedAt: '2026-01-02T10:00:00.000Z',
  name: 'Ginto import',
  prefix: 'wep_abcd1234',
  scopes: ['CAN_GET_ARTICLE'],
  expiresAt: '2027-12-31T10:00:00.000Z',
  revokedAt: null,
  lastUsedAt: null,
  createdById: 'user-1',
  createdBy: { id: 'user-1', name: 'Ada Lovelace' },
  creatorState: {
    state: 'Ok',
    blockedReason: null as string | null,
    missingScopes: [] as string[],
  },
  organizationId: null as string | null,
  organization: null as { id: string; name: string } | null,
};

const blockedBy = (blockedReason: string) => ({
  state: 'Blocked',
  blockedReason,
  missingScopes: [],
});

const users = [
  {
    id: 'user-1',
    name: 'Lovelace',
    firstName: 'Ada',
    email: 'ada@example.test',
  },
  {
    id: 'user-2',
    name: 'Hopper',
    firstName: 'Grace',
    email: 'grace@example.test',
  },
];

const listing = (...nodes: (typeof apiToken)[]) => {
  mockedUseQuery.mockImplementation((document: unknown) => {
    if (document === UserListDocument) {
      return { data: { users: { nodes: users } }, loading: false };
    }

    if (document !== ApiTokenListDocument) {
      return { data: undefined, loading: false };
    }

    return {
      data: {
        apiTokens: {
          nodes,
          totalCount: nodes.length,
          pageInfo: { hasNextPage: false, hasPreviousPage: false },
        },
      },
      loading: false,
      refetch: vi.fn(),
    };
  });
};

const tokenVariables = () =>
  mockedUseQuery.mock.calls.findLast(
    call => call[0] === ApiTokenListDocument
  )?.[1]?.variables;

const REQUIRED = [
  CanCreateApiToken.id,
  CanGetApiTokens.id,
  CanRevokeApiToken.id,
];

const renderAt = (path: string, ...extraPermissions: string[]) =>
  render(
    <ThemeProvider theme={theme}>
      <AuthContext.Provider
        value={
          {
            session: {
              sessionRoles: [
                {
                  id: 'role',
                  permissions: [...REQUIRED, ...extraPermissions].map(id => ({
                    id,
                  })),
                },
              ],
            },
          } as never
        }
      >
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route
              path="/api-tokens"
              element={<ApiTokenList />}
            >
              <Route
                path="generate"
                element={<ApiTokenGenerateRoute />}
              />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ThemeProvider>
  );

const renderList = (...extraPermissions: string[]) =>
  renderAt('/api-tokens', ...extraPermissions);

beforeEach(() => {
  localStorage.clear();
  mockedUseQuery.mockReset();
  listing(apiToken);
});

describe('ApiTokenList', () => {
  it('keeps the create drawer shut on the plain list route', () => {
    renderList();

    expect(screen.queryByText('apiTokenList.panels.generateToken')).toBeNull();
  });

  it('opens the create drawer straight from the route', async () => {
    renderAt('/api-tokens/generate');

    expect(
      await screen.findByText('apiTokenList.panels.generateToken')
    ).toBeInTheDocument();
  });

  it('leads with the status, so a dead key is seen before it is read', async () => {
    renderList();

    const headers = await screen.findAllByRole('columnheader');

    expect(headers[0]).toHaveTextContent('apiTokenList.overview.status');
  });

  it('shows the date a key expires on', async () => {
    renderList();

    expect(
      await screen.findByText(
        'apiTokenList.overview.expiresDate:2027-12-31T10:00:00.000Z'
      )
    ).toBeTruthy();
  });

  it('warns ahead of time about a key that is about to expire', async () => {
    listing({
      ...apiToken,
      expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
    });
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.expiresInDays:10')
    ).toBeTruthy();
    expect(screen.queryByText('apiTokenList.overview.active')).toBeNull();
  });

  it('keeps a key with plenty of time left plainly active', async () => {
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.active')
    ).toBeTruthy();
    expect(
      screen.queryByText(/apiTokenList\.overview\.expiresInDays/)
    ).toBeNull();
  });

  it('marks a key whose expiry has passed as expired, not active', async () => {
    listing({ ...apiToken, expiresAt: '2020-01-01T10:00:00.000Z' });
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.expired')
    ).toBeTruthy();
    expect(screen.queryByText('apiTokenList.overview.active')).toBeNull();
  });

  it('shows who a key belongs to when the reader may see everyone\u2019s', async () => {
    renderList(CanGetAllApiTokens.id);

    expect(await screen.findByText('Ada Lovelace')).toBeTruthy();
  });

  it('leaves the owner out when the reader only ever sees their own', async () => {
    renderList();

    await screen.findByText('Ginto import');

    expect(screen.queryByText('Ada Lovelace')).toBeNull();
    expect(screen.queryByText('apiTokenList.overview.owner')).toBeNull();
  });

  it('asks the api for only the keys of one status', async () => {
    renderList();

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));
    fireEvent.mouseDown(
      screen.getByRole('combobox', { name: /overview.status/ })
    );
    fireEvent.click(await screen.findByText('apiTokenList.overview.revoked'));

    await waitFor(() =>
      expect(tokenVariables().status).toBe(ApiTokenStatus.Revoked)
    );
  });

  it('offers no creator filter to a reader who only sees their own', () => {
    renderList();

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));

    expect(
      screen.getByRole('combobox', { name: /overview.status/ })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', {
        name: 'apiTokenList.overview.filterByOwner',
      })
    ).toBeNull();
  });

  it('asks the api for one creator‘s keys', async () => {
    renderList(CanGetAllApiTokens.id);

    fireEvent.click(screen.getByRole('button', { name: /filter/i }));

    const picker = await screen.findByRole('combobox', {
      name: 'apiTokenList.overview.filterByOwner',
    });

    fireEvent.mouseDown(picker);
    fireEvent.click(await screen.findByText(/Grace/));

    await waitFor(() => expect(tokenVariables().createdById).toBe('user-2'));
  });

  it('shows the organisation a key is bound to', async () => {
    listing({
      ...apiToken,
      organizationId: 'org-a',
      organization: { id: 'org-a', name: 'Dampfzentrale' },
    });
    renderList();

    expect(await screen.findByText('Dampfzentrale')).toBeTruthy();
    expect(
      screen.getByText('apiTokenList.overview.organization')
    ).toBeInTheDocument();
  });

  it('calls a key without organisation a platform key', async () => {
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.platformKey')
    ).toBeTruthy();
  });

  it('keeps a revoked key revoked even once it has expired', async () => {
    listing({
      ...apiToken,
      expiresAt: '2020-01-01T10:00:00.000Z',
      revokedAt: '2026-05-05T10:00:00.000Z',
    });
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.revoked')
    ).toBeTruthy();
    expect(screen.queryByText('apiTokenList.overview.expired')).toBeNull();
  });

  it('marks a key whose creator is gone as blocked, not active, and says why', async () => {
    listing({
      ...apiToken,
      createdById: null as never,
      createdBy: null as never,
      creatorState: blockedBy('CreatorMissing'),
    });
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.blocked')
    ).toBeTruthy();
    expect(screen.queryByText('apiTokenList.overview.active')).toBeNull();
    expect(
      screen.getByLabelText(
        'apiTokenList.overview.blockedReason.CreatorMissing'
      )
    ).toBeTruthy();
  });

  it('keeps a revoked key revoked even when its creator is gone', async () => {
    listing({
      ...apiToken,
      revokedAt: '2026-05-05T10:00:00.000Z',
      creatorState: blockedBy('CreatorInactive'),
    });
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.revoked')
    ).toBeTruthy();
    expect(screen.queryByText('apiTokenList.overview.blocked')).toBeNull();
  });

  it('warns about permissions the creator no longer holds, and names them', async () => {
    listing({
      ...apiToken,
      scopes: ['CAN_GET_ARTICLE', 'CAN_DELETE_ARTICLE'],
      creatorState: {
        state: 'Limited',
        blockedReason: null,
        missingScopes: ['CAN_DELETE_ARTICLE'],
      },
    });
    renderList();

    expect(
      await screen.findByText('apiTokenList.overview.missingScopes:1')
    ).toBeTruthy();
    expect(
      screen.getByLabelText(
        'apiTokenList.overview.missingScopesHelp:CAN_DELETE_ARTICLE'
      )
    ).toBeTruthy();
    // The key still works for the rest.
    expect(screen.getByText('apiTokenList.overview.active')).toBeTruthy();
  });

  it('says nothing about the creator of a key that simply works', async () => {
    renderList();

    await screen.findByText('apiTokenList.overview.active');

    expect(screen.queryByText('apiTokenList.overview.blocked')).toBeNull();
    expect(
      screen.queryByText(/apiTokenList\.overview\.missingScopes/)
    ).toBeNull();
  });

  it.each([
    ['apiTokenList.overview.status', 'Status'],
    ['apiTokenList.overview.scopes', 'ScopeCount'],
    ['apiTokenList.overview.lastUsed', 'LastUsedAt'],
    ['apiTokenList.overview.expires', 'ExpiresAt'],
  ])('sorts the keys on the server by the column %s', async (label, sort) => {
    renderList();

    fireEvent.click(await screen.findByRole('button', { name: label }));

    await waitFor(() => expect(tokenVariables()).toMatchObject({ sort }));
  });

  it('sorts by owner when the reader sees everyone‘s keys', async () => {
    renderAt('/api-tokens', CanGetAllApiTokens.id);

    fireEvent.click(
      await screen.findByRole('button', { name: 'apiTokenList.overview.owner' })
    );

    await waitFor(() =>
      expect(tokenVariables()).toMatchObject({ sort: 'Owner' })
    );
  });
});
