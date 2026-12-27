import type { MockLink } from '@apollo/client/testing';
import { act, screen, waitFor, within } from '@testing-library/react';
import {
  type ApproveMcpAuthorizationMutation,
  type McpAuthorizationRequestQuery,
  ApproveMcpAuthorizationDocument,
  LocalStorageKey,
  McpAuthorizationRequestDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';
import {
  MCP_CLIENT_PAUSED,
  MCP_SIGN_IN_AGAIN,
  MCP_TWO_FACTOR_MISSING,
  SIGNED_IN_AS_SOMEONE_ELSE,
} from '@wepublish/permissions';
import { type AuthContextState, AuthContext } from '@wepublish/ui/editor';
import type { GraphQLFormattedError } from 'graphql';
import i18next from 'i18next';
import { type ReactNode, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { McpConsent } from './mcpConsent';

const signedIn: AuthContextState = {
  session: {
    email: 'editor@example.com',
    sessionToken: 'session-token',
    sessionRoles: [],
  },
};

const approved =
  vi.fn<(id: string, scopes: string[], privacyMode: boolean) => void>();
const leave = vi.fn<(url: string) => void>();

const requestMock = (
  request: McpAuthorizationRequestQuery['mcpAuthorizationRequest'] = {
    __typename: 'McpAuthorizationRequest',
    clientName: 'Open WebUI',
    redirectHost: 'chat.example.test',
    scopes: ['mcp:read', 'mcp:write', 'mcp:dangerous'],
    enforcePrivacyMode: false,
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
  result: ({
    id,
    scopes,
    privacyMode,
  }: {
    id: string;
    scopes: string[];
    privacyMode: boolean;
  }) => {
    approved(id, scopes, privacyMode);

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
      {
        message: SIGNED_IN_AS_SOMEONE_ELSE,
        extensions: { code: 'FORBIDDEN' },
      },
    ],
  },
} as MockLink.MockedResponse;

const brokenApproveMock = (
  error: GraphQLFormattedError = { message: 'Internal server error' }
) =>
  ({
    request: { query: ApproveMcpAuthorizationDocument, variables: () => true },
    result: { errors: [error] },
  }) as MockLink.MockedResponse;

const failingRequestMock = {
  request: {
    query: McpAuthorizationRequestDocument,
    variables: { id: 'uid-1' },
  },
  result: { errors: [{ message: 'Internal server error' }] },
} as MockLink.MockedResponse;

function LoginProbe() {
  const { search } = useLocation();

  return <output data-testid="login">{search}</output>;
}

const renderConsent = (
  mocks: MockLink.MockedResponse[],
  session: AuthContextState = signedIn,
  wrapper = ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider value={session}>{children}</AuthContext.Provider>
  )
) =>
  renderFormRoutes(
    {
      '/login': <LoginProbe />,
      '/logout': <LoginProbe />,
      '/login/mcp/:interactionId': <McpConsent leave={leave} />,
    },
    {
      route: '/login/mcp/uid-1',
      mocks,
      wrapper,
    }
  );

const radio = (access: string) =>
  screen.getByRole('radio', { name: `mcpClients.access.${access}` });

const privacy = () =>
  screen.getByRole('switch', { name: 'mcpConsent.privacy.title' });

const privacyDialog = () =>
  screen.getByRole('dialog', { name: 'mcpConsent.privacy.offTitle' });

const risks = () => screen.getByRole('checkbox', { name: /accept/ });

const allow = () => screen.getByRole('button', { name: 'mcpConsent.allow' });

beforeEach(() => {
  localStorage.setItem(LocalStorageKey.SessionToken, 'session-token');
  approved.mockClear();
  leave.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('McpConsent', () => {
  it('sends a visitor without a session to the login, and back here after it', async () => {
    renderConsent([requestMock()], { session: null });

    expect(await screen.findByTestId('login')).toHaveTextContent(
      `?next=${encodeURIComponent('/login/mcp/uid-1')}`
    );
  });

  it('waits while the session is not known yet, instead of asking to sign in again', async () => {
    renderConsent([requestMock()], {});

    expect(
      await screen.findByRole('progressbar', { name: 'loading' })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('login')).not.toBeInTheDocument();
  });

  it('shows the client, where it runs, the editor and the account', async () => {
    renderConsent([requestMock()]);

    expect(await screen.findByText('Open WebUI')).toBeInTheDocument();
    expect(screen.getByText('chat.example.test')).toBeInTheDocument();
    expect(screen.getByText(window.location.host)).toBeInTheDocument();
    expect(screen.getByText('editor@example.com')).toBeInTheDocument();
  });

  it('says how to end the connection', async () => {
    renderConsent([requestMock()]);

    expect(await screen.findByText('mcpConsent.ending')).toBeInTheDocument();
  });

  it('starts keyboard and screen reader users at the title', async () => {
    renderConsent([requestMock()]);
    await screen.findByText('Open WebUI');

    expect(
      screen.getByRole('heading', { name: 'mcpConsent.title' })
    ).toContainElement(document.activeElement as HTMLElement);
  });

  it('lets someone on the wrong account sign in with another one and come back', async () => {
    const { user } = renderConsent([requestMock()]);

    await user.click(
      await screen.findByRole('link', { name: 'mcpConsent.otherAccount' })
    );

    expect(await screen.findByTestId('login')).toHaveTextContent(
      `?next=${encodeURIComponent('/login/mcp/uid-1')}`
    );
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

  it('marks only the dangerous level with a warning sign', async () => {
    renderConsent([requestMock()]);

    const marks = await screen.findAllByTestId('dangerousAccess');

    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('mcpClients.access.dangerous');
    expect(marks[0].querySelector('svg')).toHaveAttribute(
      'aria-hidden',
      'true'
    );
  });

  it('offers dangerous writing only where the client may have it', async () => {
    renderConsent([
      requestMock({
        __typename: 'McpAuthorizationRequest',
        clientName: 'Open WebUI',
        redirectHost: 'chat.example.test',
        scopes: ['mcp:read', 'mcp:write'],
        enforcePrivacyMode: true,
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
        redirectHost: 'chat.example.test',
        scopes: ['mcp:read'],
        enforcePrivacyMode: true,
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

    expect(
      screen.getByText('mcpConsent.risks.dataPrivate')
    ).toBeInTheDocument();
    expect(screen.getByText('mcpConsent.risks.injection')).toBeInTheDocument();
    expect(screen.queryByText('mcpConsent.risks.write')).toBeNull();
    expect(allow()).toBeDisabled();

    await user.click(risks());
    expect(allow()).toBeEnabled();

    await user.click(radio('write'));
    expect(screen.getByText('mcpConsent.risks.write')).toBeInTheDocument();
    expect(screen.queryByText('mcpConsent.risks.dangerous')).toBeNull();
    expect(risks()).not.toBeChecked();
    expect(allow()).toBeDisabled();
    expect(allow()).toHaveAccessibleDescription('mcpConsent.risks.acceptFirst');

    await user.click(radio('dangerous'));
    expect(screen.getByText('mcpConsent.risks.write')).toBeInTheDocument();
    expect(screen.getByText('mcpConsent.risks.dangerous')).toBeInTheDocument();
    expect(allow()).toBeDisabled();
  });

  it('ties the risks to the box that accepts them, without reading them out on every change', async () => {
    renderConsent([requestMock()]);
    await screen.findByText('Open WebUI');

    expect(risks()).toHaveAccessibleDescription(
      /mcpConsent\.risks\.dataPrivate/
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('loads again instead of connecting an account other than the one it shows', async () => {
    const { user } = renderConsent([requestMock(), approveMock]);

    await screen.findByText('editor@example.com');
    await user.click(risks());
    localStorage.setItem(LocalStorageKey.SessionToken, 'token-of-an-admin');
    await user.click(allow());

    await waitFor(() =>
      expect(leave).toHaveBeenCalledExactlyOnceWith('/login/mcp/uid-1')
    );
    expect(approved).not.toHaveBeenCalled();
  });

  it('asks to confirm the risks again when the account changes', async () => {
    function Session({ children }: { children: ReactNode }) {
      const [email, setEmail] = useState('editor@example.com');

      return (
        <AuthContext.Provider
          value={{ session: { ...signedIn.session!, email } }}
        >
          <button
            aria-label="switch"
            onClick={() => setEmail('admin@example.com')}
          />
          {children}
        </AuthContext.Provider>
      );
    }

    const { user } = renderConsent([requestMock()], signedIn, Session);

    await screen.findByText('editor@example.com');
    await user.click(risks());
    await user.click(screen.getByRole('button', { name: 'switch' }));

    expect(screen.getByText('admin@example.com')).toBeInTheDocument();
    expect(risks()).not.toBeChecked();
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

    await waitFor(() =>
      expect(approved).toHaveBeenCalledWith('uid-1', scopes, true)
    );
  });

  describe('privacy mode', () => {
    it('starts switched on and says what it keeps back', async () => {
      renderConsent([requestMock()]);
      await screen.findByText('Open WebUI');

      expect(privacy()).toBeChecked();
      expect(privacy()).toHaveAccessibleDescription('mcpConsent.privacy.help');
      expect(risks()).toHaveAccessibleDescription(/risks\.dataPrivate/);
    });

    it('goes off only after a warning that private data leaves the system', async () => {
      const { user } = renderConsent([requestMock(), approveMock]);
      await screen.findByText('Open WebUI');
      await user.click(risks());

      await user.click(privacy());
      expect(
        within(privacyDialog()).getByText('mcpConsent.privacy.offText')
      ).toBeInTheDocument();
      expect(privacyDialog()).toHaveAccessibleDescription(
        'mcpConsent.privacy.offText'
      );

      await user.click(
        within(privacyDialog()).getByRole('button', {
          name: 'mcpConsent.privacy.off',
        })
      );

      await waitFor(() => expect(privacy()).not.toBeChecked());
      expect(privacy()).toHaveAccessibleDescription(
        'mcpConsent.privacy.helpOff'
      );
      expect(screen.getByText('mcpConsent.risks.data')).toBeInTheDocument();
      expect(screen.queryByText('mcpConsent.risks.dataPrivate')).toBeNull();
      expect(risks()).not.toBeChecked();

      await user.click(risks());
      await user.click(allow());
      await waitFor(() =>
        expect(approved).toHaveBeenCalledWith('uid-1', ['mcp:read'], false)
      );
    });

    it.each(['button', 'Escape'])(
      'stays on when the warning is turned down with the %s',
      async how => {
        const { user } = renderConsent([requestMock(), approveMock]);
        await screen.findByText('Open WebUI');
        await user.click(risks());
        await user.click(privacy());

        if (how === 'Escape') {
          await user.keyboard('{Escape}');
        } else {
          await user.click(
            within(privacyDialog()).getByRole('button', {
              name: 'mcpConsent.privacy.keep',
            })
          );
        }

        await waitFor(() =>
          expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        );
        expect(privacy()).toBeChecked();
        expect(risks()).toBeChecked();

        await user.click(allow());
        await waitFor(() =>
          expect(approved).toHaveBeenCalledWith('uid-1', ['mcp:read'], true)
        );
      }
    );

    it('goes back on without a question', async () => {
      const { user } = renderConsent([requestMock()]);
      await screen.findByText('Open WebUI');
      await user.click(privacy());
      await user.click(
        within(privacyDialog()).getByRole('button', {
          name: 'mcpConsent.privacy.off',
        })
      );
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      );

      await user.click(privacy());

      expect(privacy()).toBeChecked();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('cannot be switched off where an admin enforces it', async () => {
      const { user } = renderConsent([
        requestMock({
          __typename: 'McpAuthorizationRequest',
          clientName: 'Open WebUI',
          redirectHost: 'chat.example.test',
          scopes: ['mcp:read'],
          enforcePrivacyMode: true,
          abortUrl: 'https://api.example.test/oauth/interaction/uid-1/abort',
        }),
        approveMock,
      ]);

      expect(
        await screen.findByText('mcpConsent.privacy.enforced')
      ).toBeInTheDocument();
      expect(screen.getByText('mcpConsent.privacy.help')).toBeInTheDocument();
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();

      await user.click(risks());
      await user.click(allow());
      await waitFor(() =>
        expect(approved).toHaveBeenCalledWith('uid-1', ['mcp:read'], true)
      );
    });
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
    expect(approved).toHaveBeenCalledWith('uid-1', ['mcp:read'], true);
  });

  it('leaves for the abort URL on deny, without approving', async () => {
    const { user } = renderConsent([requestMock(), requestMock(), approveMock]);

    await user.click(
      await screen.findByRole('button', { name: 'mcpConsent.deny' })
    );

    await waitFor(() =>
      expect(leave).toHaveBeenCalledWith(
        'https://api.example.test/oauth/interaction/uid-1/abort'
      )
    );
    expect(approved).not.toHaveBeenCalled();
  });

  it('holds everything still from allow until the browser has left, so nothing on the page differs from what was sent', async () => {
    const { user } = renderConsent([
      requestMock(),
      requestMock(),
      { ...approveMock, delay: 600 },
      approveMock,
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    const deny = screen.getByRole('button', { name: 'mcpConsent.deny' });

    for (const control of [
      allow(),
      deny,
      risks(),
      privacy(),
      radio('read'),
      radio('dangerous'),
    ]) {
      expect(control).toBeDisabled();
    }

    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(allow()).toBeDisabled();
    expect(deny).toBeDisabled();
    expect(approved).toHaveBeenCalledTimes(1);
  });

  it('shows that it is denying and lets nobody allow meanwhile', async () => {
    const { user } = renderConsent([
      requestMock(),
      { ...requestMock(), delay: 600 },
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(screen.getByRole('button', { name: 'mcpConsent.deny' }));

    expect(allow()).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /mcpConsent.deny/ })
    ).toBeDisabled();
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1));
    expect(allow()).toBeDisabled();
  });

  it('can be used again when the browser comes back to the kept page', async () => {
    const { user } = renderConsent([requestMock(), approveMock]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());
    await waitFor(() => expect(leave).toHaveBeenCalled());
    expect(allow()).toBeDisabled();

    act(() => {
      window.dispatchEvent(
        Object.assign(new Event('pageshow'), { persisted: true })
      );
    });

    expect(allow()).toBeEnabled();
  });

  it('says in the language of the page that allowing failed, and can be tried again', async () => {
    vi.spyOn(i18next, 't').mockImplementation(
      ((key: string) => key) as typeof i18next.t
    );
    const { user } = renderConsent([
      requestMock(),
      requestMock(),
      brokenApproveMock(),
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    expect(await screen.findByText('errors.unexpected')).toBeInTheDocument();
    expect(allow()).toBeEnabled();
  });

  it('asks to sign in again when the session ended meanwhile', async () => {
    const { user } = renderConsent([
      requestMock(),
      brokenApproveMock({
        message: 'Unauthorized',
        extensions: { code: 'UNAUTHENTICATED' },
      }),
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    expect(await screen.findByTestId('login')).toHaveTextContent(
      `?next=${encodeURIComponent('/login/mcp/uid-1')}`
    );
  });

  it('sends whoever signed in too long ago through the login again before showing the request', async () => {
    renderConsent([
      {
        request: {
          query: McpAuthorizationRequestDocument,
          variables: { id: 'uid-1' },
        },
        result: {
          errors: [
            { message: MCP_SIGN_IN_AGAIN, extensions: { code: 'FORBIDDEN' } },
          ],
        },
      } as MockLink.MockedResponse,
    ]);

    expect(await screen.findByTestId('login')).toHaveTextContent(
      `?next=${encodeURIComponent('/login/mcp/uid-1')}`
    );
  });

  it('asks to sign in again when the sign-in got too old while choosing', async () => {
    const { user } = renderConsent([
      requestMock(),
      brokenApproveMock({
        message: MCP_SIGN_IN_AGAIN,
        extensions: { code: 'FORBIDDEN' },
      }),
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    expect(await screen.findByTestId('login')).toHaveTextContent(
      `?next=${encodeURIComponent('/login/mcp/uid-1')}`
    );
    expect(leave).not.toHaveBeenCalled();
  });

  it('says in the language of the page that 2FA has to be set up first', async () => {
    vi.spyOn(i18next, 't').mockImplementation(
      ((key: string) => key) as typeof i18next.t
    );

    const { user } = renderConsent([
      requestMock(),
      requestMock(),
      brokenApproveMock({
        message: MCP_TWO_FACTOR_MISSING,
        extensions: { code: 'FORBIDDEN' },
      }),
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    expect(
      await screen.findByText('mcpConsent.twoFactorMissing')
    ).toBeInTheDocument();
    expect(screen.queryByText(MCP_TWO_FACTOR_MISSING)).not.toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
  });

  it.each([
    ['allow', [refusingApproveMock]],
    ['deny', []],
  ])('says so when the request expired before %s', async (button, mocks) => {
    const { user } = renderConsent([
      requestMock(),
      requestMock(null),
      ...mocks,
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(
      screen.getByRole('button', { name: `mcpConsent.${button}` })
    );

    expect(await screen.findByText('mcpConsent.expired')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'mcpConsent.allow' })
    ).not.toBeInTheDocument();
    expect(leave).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  });

  it('puts the focus on the message when trying again fails too', async () => {
    const { user } = renderConsent([failingRequestMock, failingRequestMock]);

    await user.click(
      await screen.findByRole('button', { name: 'mcpConsent.retry' })
    );

    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  });

  it('offers to try again when the request does not load', async () => {
    const { user } = renderConsent([failingRequestMock, requestMock()]);

    expect(
      await screen.findByText('mcpConsent.loadFailed')
    ).toBeInTheDocument();
    expect(screen.queryByText('Internal server error')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'mcpConsent.retry' }));

    expect(await screen.findByText('Open WebUI')).toBeInTheDocument();
  });

  it('says the request has expired when the API no longer knows it', async () => {
    renderConsent([requestMock(null)]);

    expect(await screen.findByText('mcpConsent.expired')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'mcpConsent.allow' })
    ).not.toBeInTheDocument();
  });

  it('says in the language of the page that an administrator paused the application, instead of the English reason', async () => {
    vi.spyOn(i18next, 't').mockImplementation(
      ((key: string) => key) as typeof i18next.t
    );

    const { user } = renderConsent([
      requestMock(),
      requestMock(),
      brokenApproveMock({
        message: MCP_CLIENT_PAUSED,
        extensions: { code: 'FORBIDDEN' },
      }),
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    const alert = (await screen.findByText('mcpConsent.paused')).closest(
      '[role=alert]'
    );

    expect(screen.queryByText(MCP_CLIENT_PAUSED)).not.toBeInTheDocument();
    expect(screen.queryByText('errors.forbidden')).not.toBeInTheDocument();
    await waitFor(() => expect(alert).toHaveFocus());
    expect(leave).not.toHaveBeenCalled();
    expect(allow()).toBeEnabled();
  });

  it('shows why the API refused, and stays', async () => {
    vi.spyOn(i18next, 't').mockImplementation(
      ((key: string) => key) as typeof i18next.t
    );

    const { user } = renderConsent([
      requestMock(),
      requestMock(),
      refusingApproveMock,
    ]);

    await screen.findByText('Open WebUI');
    await user.click(risks());
    await user.click(allow());

    const alert = (
      await screen.findByText('errors.signedInAsSomeoneElse')
    ).closest('[role=alert]');

    await waitFor(() => expect(alert).toHaveFocus());
    expect(leave).not.toHaveBeenCalled();
  });
});
