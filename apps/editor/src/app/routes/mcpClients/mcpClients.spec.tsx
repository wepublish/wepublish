import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type CreateMcpClientMutation,
  type CreateMcpClientMutationVariables,
  type FullMcpClientFragment,
  type McpClientsQuery,
  type RevokeMcpClientMutation,
  CreateMcpClientDocument,
  McpAccess,
  McpClientsDocument,
  RevokeMcpClientDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import { CanManageMcpClients } from '@wepublish/permissions';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';

import { McpClientCreateRoute } from './mcpClientCreateRoute';
import { McpClientList } from './mcpClientList';

const session: AuthContextState = {
  session: {
    email: 'admin@example.com',
    sessionToken: 'session-token',
    sessionRoles: [
      {
        __typename: 'UserRole',
        id: 'role-admin',
        name: 'role-admin',
        description: null,
        systemRole: false,
        permissions: [{ __typename: 'Permission', ...CanManageMcpClients }],
      },
    ],
  },
};

const openWebUi: FullMcpClientFragment = {
  __typename: 'McpClient',
  id: 'client-1',
  name: 'Open WebUI',
  clientId: 'mcp_abc',
  redirectUri: 'https://chat.example.test/oauth/clients/mcp:wep/callback',
  maxAccess: McpAccess.Write,
  createdAt: '2026-12-01T10:00:00.000Z',
  revokedAt: null,
};

const retired: FullMcpClientFragment = {
  ...openWebUi,
  id: 'client-2',
  name: 'Old laptop',
  clientId: 'mcp_old',
  redirectUri: 'http://localhost:8080/callback',
  maxAccess: McpAccess.Read,
  revokedAt: '2026-12-05T10:00:00.000Z',
};

const listRequests = vi.fn();
const created = vi.fn<(variables: CreateMcpClientMutationVariables) => void>();
const revoked = vi.fn<(id: string) => void>();

const listMock = (enabled = true): MockLink.MockedResponse => ({
  request: { query: McpClientsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: () => {
    listRequests();

    const data: McpClientsQuery = {
      __typename: 'Query',
      mcpClients: [openWebUi, retired],
      mcpServerInfo: {
        __typename: 'McpServerInfo',
        enabled,
        writeEnabled: false,
        mcpUrl: enabled ? 'https://api.example.test/mcp' : null,
        issuer: enabled ? 'https://api.example.test/oauth' : null,
        scopes: enabled ? ['mcp:read'] : [],
      },
    };

    return { data };
  },
});

const createMock: MockLink.MockedResponse = {
  request: { query: CreateMcpClientDocument, variables: () => true },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: (variables: CreateMcpClientMutationVariables) => {
    created(JSON.parse(JSON.stringify(variables)));

    const data: CreateMcpClientMutation = {
      __typename: 'Mutation',
      createMcpClient: {
        __typename: 'CreatedMcpClient',
        clientSecret: 'secret-shown-once',
        client: {
          ...openWebUi,
          id: 'client-3',
          clientId: 'mcp_new',
          name: variables.name,
          redirectUri: variables.redirectUri,
          maxAccess: variables.maxAccess,
        },
      },
    };

    return { data };
  },
};

const refusingCreateMock = {
  request: { query: CreateMcpClientDocument, variables: () => true },
  result: {
    errors: [
      {
        message:
          'Invalid redirect URI: must use https (plain http only for localhost)',
      },
    ],
  },
} as MockLink.MockedResponse;

const revokeMock: MockLink.MockedResponse = {
  request: { query: RevokeMcpClientDocument, variables: () => true },
  result: ({ id }: { id: string }) => {
    revoked(id);

    const data: RevokeMcpClientMutation = {
      __typename: 'Mutation',
      revokeMcpClient: { ...openWebUi, revokedAt: '2026-12-15T10:00:00.000Z' },
    };

    return { data };
  },
};

function McpClientRoutes() {
  return (
    <Routes>
      <Route element={<McpClientList />}>
        <Route
          index
          element={null}
        />
        <Route
          path="create"
          element={<McpClientCreateRoute />}
        />
      </Route>
    </Routes>
  );
}

function WithSession({ children }: { children: ReactNode }) {
  return (
    <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
  );
}

const renderMcpClients = (
  route: string,
  mocks: MockLink.MockedResponse[] = [listMock(), createMock, revokeMock]
) =>
  renderFormRoutes(
    { '/mcp-clients/*': <McpClientRoutes /> },
    { route, mocks, wrapper: WithSession }
  );

const drawer = () =>
  document.querySelector<HTMLElement>('.MuiDrawer-paper') as HTMLElement;

const nameInput = () =>
  within(drawer()).getByRole('textbox', { name: 'mcpClients.panels.name*' });

const redirectUriInput = () =>
  within(drawer()).getByRole('textbox', {
    name: 'mcpClients.panels.redirectUri*',
  });

const errorUnder = (input: HTMLElement) =>
  document.getElementById(input.getAttribute('aria-describedby') ?? '')
    ?.textContent;

beforeEach(() => {
  listRequests.mockClear();
  created.mockClear();
  revoked.mockClear();
});

describe('McpClientList', () => {
  it('lists the clients with their client ID, redirect URI and state, and the MCP URL', async () => {
    renderMcpClients('/mcp-clients');

    const row = (await screen.findByText('Open WebUI')).closest('tr');

    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('mcp_abc')).toBeInTheDocument();
    expect(
      within(row as HTMLElement).getByText(openWebUi.redirectUri)
    ).toBeInTheDocument();
    expect(
      within(row as HTMLElement).getByText('mcpClients.overview.active')
    ).toBeInTheDocument();

    expect(
      within(row as HTMLElement).getByText('mcpClients.access.write')
    ).toBeInTheDocument();

    const retiredRow = screen.getByText('Old laptop').closest('tr');

    expect(
      within(retiredRow as HTMLElement).getByText('mcpClients.overview.revoked')
    ).toBeInTheDocument();
    expect(
      within(retiredRow as HTMLElement).getByRole('button', {
        name: 'mcpClients.overview.revoke',
      })
    ).toBeDisabled();

    expect(
      screen.getByText('https://api.example.test/mcp')
    ).toBeInTheDocument();
    expect(
      screen.getByText(/mcpClients\.overview\.readOnly/)
    ).toBeInTheDocument();
  });

  it('says when MCP is switched off on this instance', async () => {
    renderMcpClients('/mcp-clients', [listMock(false)]);

    expect(
      await screen.findByText('mcpClients.overview.disabled')
    ).toBeInTheDocument();
  });

  it('revokes a client after confirmation', async () => {
    const { user } = renderMcpClients('/mcp-clients');

    const row = (await screen.findByText('Open WebUI')).closest('tr');

    await user.click(
      within(row as HTMLElement).getByRole('button', {
        name: 'mcpClients.overview.revoke',
      })
    );

    expect(revoked).not.toHaveBeenCalled();

    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'mcpClients.panels.confirmRevoke',
      })
    );

    await waitFor(() => expect(revoked).toHaveBeenCalledWith('client-1'));
  });
});

describe('McpClientCreateRoute', () => {
  it('creates with exact variables and shows the secret once, beside what the client needs', async () => {
    const { user, currentPath } = renderMcpClients('/mcp-clients/create');

    await waitFor(() => expect(listRequests).toHaveBeenCalled());
    await user.type(nameInput(), 'Newsroom chat');
    await user.type(
      redirectUriInput(),
      'https://chat.example.test/oauth/clients/mcp:wep/callback'
    );
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    expect(created.mock.calls[0][0]).toStrictEqual({
      name: 'Newsroom chat',
      redirectUri: 'https://chat.example.test/oauth/clients/mcp:wep/callback',
      maxAccess: 'read',
    });

    expect(
      await within(drawer()).findByText('secret-shown-once')
    ).toBeInTheDocument();
    expect(within(drawer()).getByText('mcp_new')).toBeInTheDocument();
    expect(
      within(drawer()).getByText('https://api.example.test/mcp')
    ).toBeInTheDocument();
    expect(
      within(drawer()).getByText(
        'https://chat.example.test/oauth/clients/mcp:wep/callback'
      )
    ).toBeInTheDocument();
    expect(
      within(drawer()).getByText('mcpClients.panels.secretWarning')
    ).toBeInTheDocument();
    expect(
      within(drawer()).queryByTestId('saveButton')
    ).not.toBeInTheDocument();
    expect(currentPath()).toBe('/mcp-clients/create');
  });

  it('lets the admin decide how far the client may go at most', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(
      within(drawer()).getByRole('combobox', {
        name: /mcpClients\.panels\.maxAccess/,
      })
    );

    expect(
      screen.getAllByRole('option').map(option => option.textContent)
    ).toEqual([
      'mcpClients.access.read',
      'mcpClients.access.write',
      'mcpClients.access.dangerous',
    ]);

    await user.click(
      screen.getByRole('option', { name: 'mcpClients.access.dangerous' })
    );
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({ maxAccess: 'dangerous' })
      )
    );
  });

  it('shows the server refusing a redirect URI under that field', async () => {
    const { user } = renderMcpClients('/mcp-clients/create', [
      listMock(),
      refusingCreateMock,
    ]);

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'http://chat.example.test/callback');
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(errorUnder(redirectUriInput())).toBe(
        'mcpClients.panels.invalidRedirectUri'
      )
    );
  });

  it('refuses a redirect URI that is not a URL before sending it', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'chat.example.test/callback');
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(errorUnder(redirectUriInput())).toBe(
        'mcpClients.panels.invalidRedirectUri'
      )
    );
    expect(created).not.toHaveBeenCalled();
  });
});
