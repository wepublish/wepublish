import type { MockLink } from '@apollo/client/testing';
import { MockedProvider } from '@apollo/client/testing/react';
import { McpEnabledDocument } from '@wepublish/editor/api';
import { AuthContext } from '@wepublish/ui/editor';
import { renderHook, waitFor } from '@testing-library/react';
import { ReactNode } from 'react';

import { useEditorCommands } from './useEditorCommands';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { getFixedT: () => (key: string) => key },
  }),
}));

const role = (permissions: string[]) => ({
  id: 'role',
  name: 'role',
  description: '',
  systemRole: false,
  permissions: permissions.map(id => ({
    id,
    description: id,
    deprecated: false,
  })),
});

const mcpEnabledMock = (mcpEnabled: boolean): MockLink.MockedResponse => ({
  request: { query: McpEnabledDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: { data: { __typename: 'Query', mcpEnabled } },
});

const wrapperFor =
  (session: unknown, mcpEnabled = false) =>
  ({ children }: { children: ReactNode }) => (
    <MockedProvider mocks={[mcpEnabledMock(mcpEnabled)]}>
      <AuthContext.Provider value={{ session } as never}>
        {children}
      </AuthContext.Provider>
    </MockedProvider>
  );

const idsFrom = (session: unknown) =>
  renderHook(() => useEditorCommands(), {
    wrapper: wrapperFor(session),
  }).result.current.map(command => command.id);

describe('useEditorCommands', () => {
  it('offers only what the session may reach', () => {
    const ids = idsFrom({
      email: 'editor@wepublish.ch',
      sessionToken: 'token',
      sessionRoles: [role(['CAN_GET_ARTICLES', 'CAN_CREATE_ARTICLE'])],
    });

    expect(ids).toContain('articles');
    expect(ids).toContain('createArticle');
    expect(ids).not.toContain('users');
    expect(ids).not.toContain('createUser');
  });

  it('keeps the pages that need no permission at all', () => {
    const ids = idsFrom({
      email: 'editor@wepublish.ch',
      sessionToken: 'token',
      sessionRoles: [role([])],
    });

    expect(ids).toEqual(
      expect.arrayContaining(['dashboard', 'notifications', 'logout'])
    );
  });

  it('offers the AI connections only while MCP runs', async () => {
    const session = {
      email: 'editor@wepublish.ch',
      sessionToken: 'token',
      sessionRoles: [role([])],
    };
    const ids = (mcpEnabled: boolean) =>
      renderHook(() => useEditorCommands(), {
        wrapper: wrapperFor(session, mcpEnabled),
      }).result;
    const off = ids(false);
    const on = ids(true);

    await waitFor(() =>
      expect(on.current.map(command => command.id)).toContain('mcpConnections')
    );
    expect(off.current.map(command => command.id)).not.toContain(
      'mcpConnections'
    );
  });

  it('opens on the favourites, then the pages, then the create commands', () => {
    const ids = idsFrom(undefined);

    expect(ids.slice(0, 3)).toEqual(['articles', 'pages', 'blockTemplates']);
    expect(ids.indexOf('blockTemplates')).toBeLessThan(ids.indexOf('comments'));
    expect(ids.indexOf('comments')).toBeLessThan(ids.indexOf('createArticle'));
    expect(ids.indexOf('createArticle')).toBeLessThan(ids.indexOf('logout'));
  });

  it('marks the favourites as such so they get their own heading', () => {
    const commands = renderHook(() => useEditorCommands(), {
      wrapper: wrapperFor(undefined),
    }).result.current;

    expect(
      commands.filter(command => command.group === 'favourite').map(c => c.id)
    ).toEqual(['articles', 'pages', 'blockTemplates']);
  });
});
