import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type CreateMcpClientMutation,
  type CreateMcpClientMutationVariables,
  type EndMcpConnectionMutation,
  type FullMcpClientFragment,
  type FullMcpConnectionFragment,
  type McpClientsQuery,
  type McpConnectionsQuery,
  type RevokeMcpClientMutation,
  type UpdateMcpClientMutation,
  type UpdateMcpClientMutationVariables,
  CreateMcpClientDocument,
  EndMcpConnectionDocument,
  McpAccess,
  McpClientsDocument,
  McpConnectionsDocument,
  RevokeMcpClientDocument,
  UpdateMcpClientDocument,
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
  enforcePrivacyMode: true,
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
const updated = vi.fn<(variables: UpdateMcpClientMutationVariables) => void>();
const revoked = vi.fn<(id: string) => void>();
const ended = vi.fn<(id: string) => void>();

const listMock = (
  enabled = true,
  writeEnabled = false,
  clients = [openWebUi, retired]
): MockLink.MockedResponse => ({
  request: { query: McpClientsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: () => {
    listRequests();

    const data: McpClientsQuery = {
      __typename: 'Query',
      mcpClients: clients,
      mcpServerInfo: {
        __typename: 'McpServerInfo',
        enabled,
        disabledBy: enabled ? null : 'MCP_DISABLED',
        writeEnabled,
        mcpUrl: enabled ? 'https://api.example.test/mcp' : null,
        issuer: enabled ? 'https://api.example.test/oauth' : null,
        scopes: enabled ? ['mcp:read'] : [],
      },
    };

    return { data };
  },
});

const connection: FullMcpConnectionFragment = {
  __typename: 'McpConnection',
  id: 'connection-1',
  clientId: 'mcp_abc',
  clientName: 'Open WebUI',
  access: McpAccess.Write,
  privacyMode: true,
  userName: 'Ada Lovelace',
  userEmail: 'ada@example.com',
  createdAt: '2026-12-02T10:00:00.000Z',
  expiresAt: '2027-01-01T10:00:00.000Z',
  lastUsedAt: '2026-12-04T10:00:00.000Z',
};

const connectionsMock: MockLink.MockedResponse = {
  request: { query: McpConnectionsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: () => {
    const data: McpConnectionsQuery = {
      __typename: 'Query',
      mcpConnections: [connection],
    };

    return { data };
  },
};

const failingMock = (
  query: typeof McpClientsDocument | typeof McpConnectionsDocument
) =>
  ({
    request: { query },
    result: { errors: [{ message: 'Internal server error' }] },
  }) as MockLink.MockedResponse;

const endMock: MockLink.MockedResponse = {
  request: { query: EndMcpConnectionDocument, variables: () => true },
  result: ({ id }: { id: string }) => {
    ended(id);

    const data: EndMcpConnectionMutation = {
      __typename: 'Mutation',
      endMcpConnection: true,
    };

    return { data };
  },
};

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
          enforcePrivacyMode: variables.enforcePrivacyMode,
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

const updateMock = (
  client: FullMcpClientFragment
): MockLink.MockedResponse => ({
  request: { query: UpdateMcpClientDocument, variables: () => true },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: (variables: UpdateMcpClientMutationVariables) => {
    updated(variables);

    const data: UpdateMcpClientMutation = {
      __typename: 'Mutation',
      updateMcpClient: {
        ...client,
        enforcePrivacyMode: variables.enforcePrivacyMode,
      },
    };

    return { data };
  },
});

const failingUpdateMock = {
  request: { query: UpdateMcpClientDocument, variables: () => true },
  result: { errors: [{ message: 'Internal server error' }] },
} as MockLink.MockedResponse;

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
    { route, mocks: [...mocks, connectionsMock, endMock], wrapper: WithSession }
  );

const drawer = () =>
  document.querySelector<HTMLElement>('.MuiDrawer-paper') as HTMLElement;

const nameInput = () =>
  within(drawer()).getByRole('textbox', { name: 'mcpClients.panels.name*' });

const redirectUriInput = () =>
  within(drawer()).getByRole('textbox', {
    name: 'mcpClients.panels.redirectUri*',
  });

const accessRadio = (access: string) =>
  within(drawer()).getByRole('radio', { name: `mcpClients.access.${access}` });

const enforceSwitch = () =>
  within(drawer()).getByRole('switch', { name: 'mcpClients.privacy.enforce' });

const privacyDialog = () =>
  screen.getByRole('dialog', { name: 'mcpClients.privacy.offTitle' });

const inPrivacyDialog = (name: string) =>
  within(privacyDialog()).getByRole('button', {
    name: `mcpClients.privacy.${name}`,
  });

const riskBox = () =>
  within(drawer()).getByRole('checkbox', { name: 'mcpClients.risks.accept' });

const application = (name: string) =>
  within(drawer()).getByRole('button', { name });

const errorUnder = (input: HTMLElement) =>
  document.getElementById(input.getAttribute('aria-describedby') ?? '')
    ?.textContent;

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(() => {
  listRequests.mockClear();
  created.mockClear();
  revoked.mockClear();
  updated.mockClear();
  ended.mockClear();
});

describe('McpClientList', () => {
  it('lists the clients with their client ID, redirect URI and state, and the MCP URL', async () => {
    renderMcpClients('/mcp-clients');

    const row = (await screen.findByText('mcp_abc')).closest('tr');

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
        name: 'mcpClients.overview.revokeFor',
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

  it('mentions writing only when this instance does not allow it', async () => {
    renderMcpClients('/mcp-clients', [listMock(true, true)]);

    expect(
      await screen.findByText('https://api.example.test/mcp')
    ).toBeInTheDocument();
    expect(screen.queryByText(/overview\.readOnly/)).not.toBeInTheDocument();
  });

  it('shows how many are connected through a client, and who', async () => {
    renderMcpClients('/mcp-clients');

    const person = await screen.findByText('Ada Lovelace');

    expect(
      within(person.closest('tr') as HTMLElement).getByText(/ada@example\.com/)
    ).toBeInTheDocument();

    const [clients] = screen.getAllByRole('table');
    const row = within(clients).getByText('Open WebUI').closest('tr');
    const retiredRow = within(clients).getByText('Old laptop').closest('tr');

    expect(within(row as HTMLElement).getByText('1')).toBeInTheDocument();
    expect(
      within(retiredRow as HTMLElement).getByText('0')
    ).toBeInTheDocument();
  });

  it('does not claim that nobody is connected when the connections do not load', async () => {
    renderMcpClients('/mcp-clients', [
      listMock(),
      failingMock(McpConnectionsDocument),
    ]);

    expect(
      await screen.findByText('mcpConnections.loadFailed')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('mcpConnections.emptyAll')
    ).not.toBeInTheDocument();

    const row = (await screen.findByText('mcp_abc')).closest('tr');

    expect(within(row as HTMLElement).getByText('–')).toBeInTheDocument();
    expect(within(row as HTMLElement).queryByText('0')).not.toBeInTheDocument();
  });

  it('counts nobody before the connections are known', async () => {
    renderMcpClients('/mcp-clients', [
      listMock(),
      { ...connectionsMock, delay: Number.POSITIVE_INFINITY },
    ]);

    const row = (await screen.findByText('mcp_abc')).closest('tr');

    expect(within(row as HTMLElement).getByText('–')).toBeInTheDocument();
  });

  it('does not claim that there are no clients when they do not load', async () => {
    renderMcpClients('/mcp-clients', [failingMock(McpClientsDocument)]);

    expect(
      await screen.findByText('mcpClients.overview.loadFailed')
    ).toBeInTheDocument();
    expect(screen.queryByText('listView.table.empty')).not.toBeInTheDocument();
  });

  it("ends one person's connection after confirmation", async () => {
    const { user } = renderMcpClients('/mcp-clients');

    const row = (await screen.findByText('Ada Lovelace')).closest('tr');

    await user.click(
      within(row as HTMLElement).getByRole('button', {
        name: 'mcpConnections.endForPerson',
      })
    );
    expect(ended).not.toHaveBeenCalled();

    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'mcpConnections.end',
      })
    );

    await waitFor(() => expect(ended).toHaveBeenCalledWith('connection-1'));
  });

  describe('privacy mode of a client', () => {
    const switches = () =>
      screen.findAllByRole('switch', { name: 'mcpClients.privacy.enforceFor' });

    it('can be changed for an active client, not for a revoked one', async () => {
      renderMcpClients('/mcp-clients');
      const [active, revokedOne] = await switches();

      expect(active).toBeChecked();
      expect(active).toBeEnabled();
      expect(revokedOne).toBeDisabled();
    });

    it('is no longer enforced only after a warning', async () => {
      const { user } = renderMcpClients('/mcp-clients', [
        listMock(),
        updateMock(openWebUi),
      ]);

      await user.click((await switches())[0]);
      expect(updated).not.toHaveBeenCalled();
      expect(privacyDialog()).toHaveTextContent(
        /mcpClients\.privacy\.offText.*mcpClients\.privacy\.offExisting/
      );

      await user.click(inPrivacyDialog('off'));
      await waitFor(() =>
        expect(updated).toHaveBeenCalledWith({
          id: 'client-1',
          enforcePrivacyMode: false,
        })
      );
      await waitFor(async () =>
        expect((await switches())[0]).not.toBeChecked()
      );
    });

    it('is enforced again without a question', async () => {
      const open = { ...openWebUi, enforcePrivacyMode: false };
      const { user } = renderMcpClients('/mcp-clients', [
        listMock(true, false, [open]),
        updateMock(open),
      ]);

      await user.click((await switches())[0]);

      await waitFor(() =>
        expect(updated).toHaveBeenCalledWith({
          id: 'client-1',
          enforcePrivacyMode: true,
        })
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('takes no second answer while it is being lifted, so "keep" cannot be overruled', async () => {
      const { user } = renderMcpClients('/mcp-clients', [
        listMock(),
        { ...updateMock(openWebUi), delay: 600 },
      ]);

      await user.click((await switches())[0]);
      await user.click(inPrivacyDialog('off'));

      expect(inPrivacyDialog('keep')).toBeDisabled();
      await user.keyboard('{Escape}');
      expect(privacyDialog()).toBeInTheDocument();

      await waitFor(
        () => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
        { timeout: 4000 }
      );
      expect((await switches())[0]).not.toBeChecked();
    });

    it('keeps the focus on the switch and says that it worked', async () => {
      const open = { ...openWebUi, enforcePrivacyMode: false };
      const { user } = renderMcpClients('/mcp-clients', [
        listMock(true, false, [open]),
        { ...updateMock(open), delay: 600 },
      ]);
      const [toggle] = await switches();

      toggle.focus();
      await user.keyboard(' ');
      expect(toggle).toHaveFocus();
      await user.keyboard(' ');

      expect(
        await screen.findByText('mcpClients.privacy.enforced')
      ).toBeInTheDocument();
      expect(toggle).toHaveFocus();
      expect(updated).toHaveBeenCalledTimes(1);
    });

    it('stays as it was when the change fails', async () => {
      const { user } = renderMcpClients('/mcp-clients', [
        listMock(),
        failingUpdateMock,
      ]);

      await user.click((await switches())[0]);
      await user.click(inPrivacyDialog('off'));

      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: 'mcpClients.privacy.offTitle' })
        ).not.toBeInTheDocument()
      );
      expect((await switches())[0]).toBeChecked();
    });
  });

  it('cannot be cancelled any more while the client is being revoked', async () => {
    const { user } = renderMcpClients('/mcp-clients', [
      listMock(),
      { ...revokeMock, delay: 600 },
    ]);
    const row = (await screen.findByText('mcp_abc')).closest('tr');

    await user.click(
      within(row as HTMLElement).getByRole('button', {
        name: 'mcpClients.overview.revokeFor',
      })
    );
    await user.click(
      screen.getByRole('button', { name: 'mcpClients.panels.confirmRevoke' })
    );

    expect(
      screen.getByRole('button', { name: 'mcpClients.panels.cancel' })
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(revoked).toHaveBeenCalledWith('client-1'));
  });

  it('revokes a client after confirmation', async () => {
    const { user } = renderMcpClients('/mcp-clients');

    const row = (await screen.findByText('mcp_abc')).closest('tr');

    await user.click(
      within(row as HTMLElement).getByRole('button', {
        name: 'mcpClients.overview.revokeFor',
      })
    );

    expect(revoked).not.toHaveBeenCalled();

    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'mcpClients.panels.confirmRevoke',
      })
    );

    await waitFor(() => expect(revoked).toHaveBeenCalledWith('client-1'));
    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: 'mcpClients.overview.create' })
      ).toHaveFocus()
    );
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
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    expect(created.mock.calls[0][0]).toStrictEqual({
      name: 'Newsroom chat',
      redirectUri: 'https://chat.example.test/oauth/clients/mcp:wep/callback',
      maxAccess: 'read',
      enforcePrivacyMode: true,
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

  it('fills in name and redirect URI of a common application', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    expect(
      within(drawer()).getByRole('group', {
        name: 'mcpClients.panels.application',
      })
    ).toContainElement(application('ChatGPT'));

    await user.click(application('ChatGPT'));

    expect(nameInput()).toHaveValue('ChatGPT');
    expect(redirectUriInput()).toHaveValue(
      'https://chatgpt.com/connector_platform_oauth_redirect'
    );
    expect(application('ChatGPT')).toHaveAttribute('aria-pressed', 'true');
    expect(application('Claude')).toHaveAttribute('aria-pressed', 'false');

    await user.click(application('Claude'));

    expect(nameInput()).toHaveValue('Claude');
    expect(redirectUriInput()).toHaveValue(
      'https://claude.ai/api/mcp/auth_callback'
    );
  });

  it('keeps a name the admin typed when an application is chosen', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.click(application('ChatGPT'));

    expect(nameInput()).toHaveValue('Newsroom chat');
  });

  it('does not accept the placeholder of an application people host themselves', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.click(application('Open WebUI'));
    expect(redirectUriInput()).toHaveValue(
      'https://<mcpClients.panels.yourAddress>/oauth/clients/mcp:wepublish/callback'
    );

    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(errorUnder(redirectUriInput())).toBe(
        'mcpClients.panels.invalidRedirectUri'
      )
    );
    expect(created).not.toHaveBeenCalled();
  });

  it('recommends We.Assist and shows the connection ID it needs', async () => {
    vi.stubEnv('APP_NAME', '');
    const { user } = renderMcpClients('/mcp-clients/create');

    expect(
      within(drawer()).getByText('mcpClients.panels.weAssist')
    ).toBeInTheDocument();

    await user.click(application('We.Publish We.Assist'));

    expect(nameInput()).toHaveValue('We.Publish We.Assist');
    expect(redirectUriInput()).toHaveValue(
      'https://chat.wepublish.cloud/oauth/clients/mcp:wepublish-local/callback'
    );
    expect(application('Open WebUI')).toHaveAttribute('aria-pressed', 'false');

    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await within(drawer()).findByText('secret-shown-once');

    expect(
      within(drawer()).getByText('mcpClients.applications.weAssist')
    ).toBeInTheDocument();
    expect(within(drawer()).getByText('wepublish-local')).toBeInTheDocument();
  });

  it('points out a provider outside Europe while it is being configured', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');
    const notice = () =>
      within(drawer()).queryByText('mcpClients.panels.notEuropean');

    expect(notice()).not.toBeInTheDocument();

    await user.click(application('ChatGPT'));
    expect(notice()).toBeInTheDocument();

    for (const name of ['We.Publish We.Assist', 'Open WebUI', 'n8n']) {
      await user.click(application(name));
      expect(notice()).not.toBeInTheDocument();
    }

    await user.clear(redirectUriInput());
    await user.type(
      redirectUriInput(),
      'https://claude.ai/api/mcp/auth_callback'
    );
    expect(notice()).toBeInTheDocument();
  });

  it('says what to enter in the application the client is for', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.click(application('ChatGPT'));
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await within(drawer()).findByText('secret-shown-once');

    expect(
      within(drawer()).getByText('mcpClients.applications.chatGpt')
    ).toBeInTheDocument();
    expect(
      within(drawer()).queryByText('mcpClients.panels.nextSteps')
    ).not.toBeInTheDocument();
    expect(
      within(drawer()).queryByText('https://api.example.test/oauth/token')
    ).not.toBeInTheDocument();
  });

  it('shows the OAuth addresses and scopes where an application asks for them', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.click(application('Microsoft 365 Copilot'));
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await within(drawer()).findByText('secret-shown-once');

    for (const value of [
      'https://api.example.test/oauth/auth',
      'https://api.example.test/oauth/token',
      'mcp:read',
    ]) {
      expect(within(drawer()).getByText(value)).toBeInTheDocument();
    }
  });

  it('says when the MCP URL is missing beside the secret, and loads it again', async () => {
    const { user } = renderMcpClients('/mcp-clients/create', [
      failingMock(McpClientsDocument),
      createMock,
      failingMock(McpClientsDocument),
      listMock(),
    ]);

    await user.type(nameInput(), 'We.Assist');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(
      within(drawer()).getByRole('button', { name: 'mcpClients.panels.create' })
    );

    expect(
      await within(drawer()).findByText('mcpClients.panels.urlMissing')
    ).toBeInTheDocument();

    await user.click(
      within(drawer()).getByRole('button', { name: 'mcpConsent.retry' })
    );

    expect(
      await within(drawer()).findByText('mcpClients.panels.mcpUrl')
    ).toBeInTheDocument();
    expect(
      within(drawer()).queryByText('mcpClients.panels.urlMissing')
    ).not.toBeInTheDocument();
  });

  it('does not lose the secret to a click beside the drawer', async () => {
    const { user, currentPath } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await within(drawer()).findByText('secret-shown-once');

    await user.click(
      document.querySelector('.MuiBackdrop-root') as HTMLElement
    );
    await user.keyboard('{Escape}');

    expect(within(drawer()).getByText('secret-shown-once')).toBeInTheDocument();
    expect(currentPath()).toBe('/mcp-clients/create');

    await user.click(
      within(drawer()).getByRole('button', { name: 'mcpClients.panels.done' })
    );
    await waitFor(() => expect(currentPath()).toBe('/mcp-clients'));
  });

  it('cannot be closed while the client is being created, and then starts at what to do', async () => {
    const { user, currentPath } = renderMcpClients('/mcp-clients/create', [
      listMock(),
      { ...createMock, delay: 2_000 },
    ]);

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    const close = within(drawer()).getByRole('button', { name: 'close' });

    await waitFor(() => expect(close).toBeDisabled());
    await user.keyboard('{Escape}');
    await user.click(
      document.querySelector('.MuiBackdrop-root') as HTMLElement
    );

    expect(
      screen.queryByText('form.view.discardChanges.title')
    ).not.toBeInTheDocument();

    await within(drawer()).findByText(
      'secret-shown-once',
      {},
      { timeout: 10_000 }
    );

    await waitFor(() =>
      expect(
        within(drawer()).getByText('mcpClients.panels.nextSteps')
      ).toHaveFocus()
    );
    expect(close).toBeEnabled();
    expect(currentPath()).toBe('/mcp-clients/create');
  });

  it('can be closed again when creating the client failed', async () => {
    const { user } = renderMcpClients('/mcp-clients/create', [
      listMock(),
      refusingCreateMock,
    ]);

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'http://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(errorUnder(redirectUriInput())).toBe(
        'mcpClients.panels.invalidRedirectUri'
      )
    );
    expect(
      within(drawer()).getByRole('button', { name: 'close' })
    ).toBeEnabled();
  });

  it('clears the errors of fields that choosing an application fills in', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.click(within(drawer()).getByTestId('saveButton'));
    await waitFor(() => expect(nameInput()).toBeInvalid());
    expect(redirectUriInput()).toBeInvalid();

    await user.click(application('ChatGPT'));

    await waitFor(() => expect(nameInput()).toBeValid());
    expect(redirectUriInput()).toBeValid();
  });

  it('asks again when another application is chosen after the risks were confirmed', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.click(application('We.Publish We.Assist'));
    await user.click(riskBox());
    await user.click(application('ChatGPT'));

    expect(riskBox()).not.toBeChecked();
  });

  it('says beside the levels when this instance only allows reading', async () => {
    renderMcpClients('/mcp-clients/create');

    expect(
      await within(drawer()).findByText('mcpClients.overview.readOnly')
    ).toBeInTheDocument();
  });

  it('copies each value the application asks for and says where they go', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await within(drawer()).findByText('secret-shown-once');

    expect(
      within(drawer()).getByText('mcpClients.panels.nextSteps')
    ).toBeInTheDocument();

    const copyButtons = within(drawer()).getAllByRole('button', {
      name: 'mcpClients.panels.copyValue',
    });
    expect(copyButtons).toHaveLength(2);
    await user.click(copyButtons[0]);
    await expect(navigator.clipboard.readText()).resolves.toBe('mcp_new');
  });

  it('says that nobody can connect yet instead of what to enter while MCP is switched off', async () => {
    const { user } = renderMcpClients('/mcp-clients/create', [
      listMock(false),
      createMock,
    ]);

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await within(drawer()).findByText('secret-shown-once');

    expect(
      within(drawer()).getByText('mcpClients.overview.disabled')
    ).toBeInTheDocument();
    expect(
      within(drawer()).queryByText('mcpClients.panels.nextSteps')
    ).not.toBeInTheDocument();
  });

  it('lets the admin decide how far the client may go at most, with every level in view', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');

    expect(within(drawer()).queryByRole('combobox')).not.toBeInTheDocument();
    expect(
      within(drawer()).getByRole('radiogroup', {
        name: 'mcpClients.panels.maxAccess',
      })
    ).toHaveAccessibleDescription('mcpClients.panels.maxAccessHelp');
    expect(accessRadio('read')).toBeChecked();
    expect(accessRadio('write')).toHaveAccessibleDescription(
      'mcpClients.accessHelp.write'
    );

    await user.click(accessRadio('dangerous'));
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({ maxAccess: 'dangerous' })
      )
    );
  });

  it('marks only the dangerous level with a warning sign', async () => {
    renderMcpClients('/mcp-clients/create');

    await waitFor(() => expect(accessRadio('dangerous')).toBeInTheDocument());

    const marks = within(drawer()).getAllByTestId('dangerousAccess');

    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('mcpClients.access.dangerous');
    expect(marks[0].querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true'
    );
  });

  it('says what can happen at the level chosen', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await waitFor(() => expect(accessRadio('read')).toBeChecked());
    expect(riskBox()).toHaveAccessibleDescription(
      /risks\.secret.*risks\.dataPrivate.*risks\.mistakes.*risks\.injection/
    );
    expect(within(drawer()).queryByText('mcpClients.risks.write')).toBeNull();

    await user.click(accessRadio('write'));
    expect(
      within(drawer()).getByText('mcpClients.risks.write')
    ).toBeInTheDocument();
    expect(
      within(drawer()).queryByText('mcpClients.risks.dangerous')
    ).toBeNull();

    await user.click(accessRadio('dangerous'));
    expect(
      within(drawer()).getByText('mcpClients.risks.write')
    ).toBeInTheDocument();
    expect(
      within(drawer()).getByText('mcpClients.risks.dangerous')
    ).toBeInTheDocument();
  });

  it.each(['read', 'write', 'dangerous'])(
    'creates a client with the level %s only once the risks are confirmed, in one step',
    async access => {
      const { user } = renderMcpClients('/mcp-clients/create');

      await user.type(nameInput(), 'Newsroom chat');
      await user.type(redirectUriInput(), 'https://chat.example.test/callback');
      await user.click(accessRadio(access));
      expect(within(drawer()).getAllByRole('checkbox')).toEqual([riskBox()]);

      await user.click(within(drawer()).getByTestId('saveButton'));
      await waitFor(() => expect(riskBox()).toBeInvalid());
      expect(riskBox()).toHaveAccessibleDescription(
        /mcpClients\.risks\.acceptFirst/
      );
      expect(created).not.toHaveBeenCalled();

      await user.click(riskBox());
      await user.click(within(drawer()).getByTestId('saveButton'));
      await waitFor(() => expect(created).toHaveBeenCalledTimes(1));
    }
  );

  it('enforces the privacy mode unless the admin takes that back after a warning', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    expect(enforceSwitch()).toBeChecked();
    expect(enforceSwitch()).toHaveAccessibleDescription(
      'mcpClients.privacy.help'
    );

    await user.click(enforceSwitch());
    expect(
      within(privacyDialog()).getByText('mcpClients.privacy.offText')
    ).toBeInTheDocument();
    await user.click(inPrivacyDialog('keep'));
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'mcpClients.privacy.offTitle' })
      ).not.toBeInTheDocument()
    );
    expect(enforceSwitch()).toBeChecked();
    expect(riskBox()).toBeChecked();

    await user.click(enforceSwitch());
    await user.click(inPrivacyDialog('off'));
    await waitFor(() => expect(enforceSwitch()).not.toBeChecked());
    expect(enforceSwitch()).toHaveAccessibleDescription(
      'mcpClients.privacy.helpOff'
    );
    expect(
      within(drawer()).getByText('mcpClients.risks.data')
    ).toBeInTheDocument();
    expect(riskBox()).not.toBeChecked();

    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));
    await waitFor(() =>
      expect(created).toHaveBeenCalledWith(
        expect.objectContaining({ enforcePrivacyMode: false })
      )
    );
  });

  it('asks again when the level changes after the risks were confirmed', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.click(accessRadio('write'));
    await user.click(riskBox());
    await user.click(accessRadio('dangerous'));

    expect(riskBox()).not.toBeChecked();
  });

  it('shows the server refusing a redirect URI under that field', async () => {
    const { user } = renderMcpClients('/mcp-clients/create', [
      listMock(),
      refusingCreateMock,
    ]);

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'http://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(errorUnder(redirectUriInput())).toBe(
        'mcpClients.panels.invalidRedirectUri'
      )
    );
  });

  it('refuses a name made only of spaces', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), '   ');
    await user.type(redirectUriInput(), 'https://chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() => expect(nameInput()).toBeInvalid());
    expect(created).not.toHaveBeenCalled();
  });

  it('refuses a redirect URI that is not a URL before sending it', async () => {
    const { user } = renderMcpClients('/mcp-clients/create');

    await user.type(nameInput(), 'Newsroom chat');
    await user.type(redirectUriInput(), 'chat.example.test/callback');
    await user.click(riskBox());
    await user.click(within(drawer()).getByTestId('saveButton'));

    await waitFor(() =>
      expect(errorUnder(redirectUriInput())).toBe(
        'mcpClients.panels.invalidRedirectUri'
      )
    );
    expect(created).not.toHaveBeenCalled();
  });
});
