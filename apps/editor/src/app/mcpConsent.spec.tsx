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

const approved = vi.fn<(id: string) => void>();
const leave = vi.fn<(url: string) => void>();

const requestMock = (
  request: McpAuthorizationRequestQuery['mcpAuthorizationRequest'] = {
    __typename: 'McpAuthorizationRequest',
    clientName: 'Open WebUI',
    instance: 'api.example.test',
    scopes: ['mcp:read', 'mcp:write'],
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
  result: ({ id }: { id: string }) => {
    approved(id);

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

  it('shows the client, the instance, the account and the rights asked for', async () => {
    renderConsent([requestMock()]);

    expect(await screen.findByText('Open WebUI')).toBeInTheDocument();
    expect(screen.getByText('api.example.test')).toBeInTheDocument();
    expect(screen.getByText('editor@example.com')).toBeInTheDocument();
    expect(screen.getByText('mcpConsent.scopes.read')).toBeInTheDocument();
    expect(screen.getByText('mcpConsent.scopes.write')).toBeInTheDocument();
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
      await screen.findByText('mcpConsent.scopes.read')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('mcpConsent.scopes.write')
    ).not.toBeInTheDocument();
  });

  it('approves on allow and leaves for the URL the API returns', async () => {
    const { user } = renderConsent([requestMock(), approveMock]);

    await user.click(
      await screen.findByRole('button', { name: 'mcpConsent.allow' })
    );

    await waitFor(() =>
      expect(leave).toHaveBeenCalledWith(
        'https://api.example.test/oauth/interaction/uid-1/complete?code=abc'
      )
    );
    expect(approved).toHaveBeenCalledWith('uid-1');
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

    await user.click(
      await screen.findByRole('button', { name: 'mcpConsent.allow' })
    );

    expect(
      await screen.findByText(
        'Only users who may sign in to the editor can connect.'
      )
    ).toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
  });
});
