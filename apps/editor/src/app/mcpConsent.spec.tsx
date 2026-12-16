import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor } from '@testing-library/react';
import {
  type ApproveMcpAuthorizationMutation,
  type McpAuthorizationRequestQuery,
  ApproveMcpAuthorizationDocument,
  McpAuthorizationRequestDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

import { McpConsent } from './mcpConsent';

const signedIn: AuthContextState = {
  session: {
    email: 'editor@example.com',
    sessionToken: 'session-token',
    sessionRoles: [],
  },
};

const approved = vi.fn<(id: string, scopes: string[]) => void>();
const leave = vi.fn<(url: string) => void>();

const requestMock = (
  request: McpAuthorizationRequestQuery['mcpAuthorizationRequest'] = {
    __typename: 'McpAuthorizationRequest',
    clientName: 'Open WebUI',
    instance: 'api.example.test',
    scopes: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
    abortUrl: 'https://api.example.test/oauth/interaction/uid-1/abort',
  }
): MockLink.MockedResponse => ({
  request: {
    query: McpAuthorizationRequestDocument,
    variables: { id: 'uid-1' },
  },
  result: () => {
    const data: McpAuthorizationRequestQuery = {
      __typename: 'Query',
      mcpAuthorizationRequest: request,
    };

    return { data };
  },
});

const approveMock: MockLink.MockedResponse = {
  request: { query: ApproveMcpAuthorizationDocument, variables: () => true },
  result: ({ id, scopes }: { id: string; scopes: string[] }) => {
    approved(id, scopes);

    const data: ApproveMcpAuthorizationMutation = {
      __typename: 'Mutation',
      approveMcpAuthorization: {
        __typename: 'McpAuthorizationApproval',
        redirectUrl:
          'https://api.example.test/oauth/interaction/uid-1/complete?code=abc',
      },
    };

    return { data };
  },
};

const refusingApproveMock = {
  request: { query: ApproveMcpAuthorizationDocument, variables: () => true },
  result: {
    errors: [
      { message: 'Only users who may sign in to the editor can connect.' },
    ],
  },
} as MockLink.MockedResponse;

function LoginProbe() {
  const { search } = useLocation();

  return <output data-testid="login">{search}</output>;
}

const renderConsent = (
  mocks: MockLink.MockedResponse[],
  session: AuthContextState = signedIn
) =>
  renderFormRoutes(
    {
      '/login': <LoginProbe />,
      '/login/mcp/:interactionId': <McpConsent leave={leave} />,
    },
    {
      route: '/login/mcp/uid-1',
      mocks,
      wrapper: ({ children }: { children: ReactNode }) => (
        <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
      ),
    }
  );

const radio = (access: string) =>
  screen.getByRole('radio', { name: `mcpClients.access.${access}` });

const risks = () => screen.getByRole('checkbox', { name: /accept/ });

const allow = () => screen.getByRole('button', { name: 'mcpConsent.allow' });

beforeEach(() => {
  approved.mockClear();
  leave.mockClear();
});

describe('McpConsent', () => {
  it('sends a visitor without a session to the login, and back here after it', async () => {
    renderConsent([requestMock()], { session: null });

    expect(await screen.findByTestId('login')).toHaveTextContent(
      `?next=${encodeURIComponent('/login/mcp/uid-1')}`
    );
  });

  it('shows the client, the instance and the account', async () => {
    renderConsent([requestMock()]);

    expect(await screen.findByText('Open WebUI')).toBeInTheDocument();
    expect(screen.getByText('api.example.test')).toBeInTheDocument();
    expect(screen.getByText('editor@example.com')).toBeInTheDocument();
  });

  it('offers every level the client may have, with reading chosen', async () => {
    renderConsent([requestMock()]);

    await screen.findByText('Open WebUI');

    expect(radio('read')).toBeChecked();
    expect(radio('write')).not.toBeChecked();
    expect(radio('dangerous')).not.toBeChecked();
    expect(radio('write')).toHaveAccessibleDescription(
      'mcpConsent.access.write'
    );
  });

  it('offers dangerous writing only where the client may have it', async () => {
    renderConsent([
      requestMock({
        __typename: 'McpAuthorizationRequest',
        clientName: 'Open WebUI',
        instance: 'api.example.test',
        scopes: ['mcp:read', 'mcp:write'],
        abortUrl: 'https://api.example.test/oauth/interaction/uid-1/abort',
      }),
    ]);

    await screen.findByText('Open WebUI');

    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(
      screen.queryByRole('radio', { name: 'mcpClients.access.dangerous' })
    ).not.toBeInTheDocument();
  });

  it('shows only reading when that is all the client gets', async () => {
    renderConsent([
      requestMock({
        __typename: 'McpAuthorizationRequest',
        clientName: 'Open WebUI',
        instance: 'api.example.test',
        scopes: ['mcp:read'],
        abortUrl: 'https://api.example.test/oauth/interaction/uid-1/abort',
      }),
    ]);

    expect(
      await screen.findByText('mcpClients.access.read')
    ).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(
      screen.queryByText('mcpClients.access.write')
    ).not.toBeInTheDocument();
  });

  it('names the risks of the level chosen and allows only once they are accepted', async () => {
    const { user } = renderConsent([requestMock()]);

    await screen.findByText('Open WebUI');

    expect(screen.getByText('mcpConsent.risks.data')).toBeInTheDocument();
    expect(screen.queryByText('mcpConsent.risks.write')).toBeNull();
    expect(allow()).toBeDisabled();

    await user.click(risks());
    expect(allow()).toBeEnabled();

    await user.click(radio('write'));
    expect(screen.getByText('mcpConsent.risks.write')).toBeInTheDocument();
    expect(screen.queryByText('mcpConsent.risks.dangerous')).toBeNull();
    expect(risks()).not.toBeChecked();
    expect(allow()).toBeDisabled();

    await user.click(radio('dangerous'));
    expect(screen.getByText('mcpConsent.risks.write')).toBeInTheDocument();
    expect(screen.getByText('mcpConsent.risks.dangerous')).toBeInTheDocument();
    expect(allow()).toBeDisabled();
  });

  it.each([
    ['read', ['mcp:read']],
    ['write', ['mcp:read', 'mcp:write']],
    ['dangerous', ['mcp:read', 'mcp:write', 'mcp:dangerous']],
  ])('allows exactly the level chosen: %s', async (access, scopes) => {
    const { user } = renderConsent([requestMock(), approveMock]);

    await screen.findByText('Open WebUI');
    await user.click(radio(access));
    await user.click(risks());
    await user.click(allow());

    await waitFor(() => expect(approved).toHaveBeenCalledWith('uid-1', scopes));
  });

  it('approves on allow and leaves for the URL the API returns', async () => {
    const { user } = renderConsent([requestMock(), approveMock]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    await waitFor(() =>
      expect(leave).toHaveBeenCalledWith(
        'https://api.example.test/oauth/interaction/uid-1/complete?code=abc'
      )
    );
    expect(approved).toHaveBeenCalledWith('uid-1', ['mcp:read']);
  });

  it('leaves for the abort URL on deny, without approving', async () => {
    const { user } = renderConsent([requestMock(), approveMock]);

    await user.click(
      await screen.findByRole('button', { name: 'mcpConsent.deny' })
    );

    expect(leave).toHaveBeenCalledWith(
      'https://api.example.test/oauth/interaction/uid-1/abort'
    );
    expect(approved).not.toHaveBeenCalled();
  });

  it('says the request has expired when the API no longer knows it', async () => {
    renderConsent([requestMock(null)]);

    expect(await screen.findByText('mcpConsent.expired')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'mcpConsent.allow' })
    ).not.toBeInTheDocument();
  });

  it('shows why the API refused, and stays', async () => {
    const { user } = renderConsent([requestMock(), refusingApproveMock]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    expect(
      await screen.findByText(
        'Only users who may sign in to the editor can connect.'
      )
    ).toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
  });
});
