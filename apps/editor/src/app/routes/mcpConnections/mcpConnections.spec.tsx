import type { MockLink } from '@apollo/client/testing';
import { screen, waitFor, within } from '@testing-library/react';
import {
  type EndMcpConnectionMutation,
  type FullMcpConnectionFragment,
  type MyMcpConnectionsQuery,
  EndMcpConnectionDocument,
  McpAccess,
  MyMcpConnectionsDocument,
} from '@wepublish/editor/api';
import { renderFormRoutes } from '@wepublish/form/editor/testing';

import { MyMcpConnections } from './myMcpConnections';

const claude: FullMcpConnectionFragment = {
  __typename: 'McpConnection',
  id: 'connection-1',
  clientId: 'mcp_claude',
  clientName: 'Claude',
  clientPausedAt: null,
  access: McpAccess.Read,
  privacyMode: true,
  userName: 'Ada Lovelace',
  userEmail: 'ada@example.com',
  createdAt: '2026-12-02T10:00:00.000Z',
  expiresAt: '2027-01-01T10:00:00.000Z',
  lastUsedAt: '2026-12-04T10:00:00.000Z',
};

const ended = vi.fn<(id: string) => void>();
let connections: FullMcpConnectionFragment[] = [];

const listMock: MockLink.MockedResponse = {
  request: { query: MyMcpConnectionsDocument },
  maxUsageCount: Number.POSITIVE_INFINITY,
  result: () => {
    const data: MyMcpConnectionsQuery = {
      __typename: 'Query',
      myMcpConnections: connections,
    };

    return { data };
  },
};

const failingListMock = {
  request: { query: MyMcpConnectionsDocument },
  result: { errors: [{ message: 'Internal server error' }] },
} as MockLink.MockedResponse;

const endMock: MockLink.MockedResponse = {
  request: { query: EndMcpConnectionDocument, variables: () => true },
  result: ({ id }: { id: string }) => {
    ended(id);
    connections = connections.filter(connection => connection.id !== id);

    const data: EndMcpConnectionMutation = {
      __typename: 'Mutation',
      endMcpConnection: true,
    };

    return { data };
  },
};

const renderConnections = (mocks = [listMock, endMock]) =>
  renderFormRoutes(
    { '/mcp-connections': <MyMcpConnections /> },
    { route: '/mcp-connections', mocks }
  );

beforeEach(() => {
  ended.mockClear();
  connections = [claude];
});

describe('MyMcpConnections', () => {
  it('lists the applications connected to the account and what they may do', async () => {
    renderConnections();

    const row = (await screen.findByText('Claude')).closest(
      'tr'
    ) as HTMLElement;

    expect(within(row).getByText('mcpClients.access.read')).toBeInTheDocument();
    expect(screen.queryByText('Ada Lovelace')).not.toBeInTheDocument();
  });

  it.each([
    [true, 'mcpConnections.privacyOn'],
    [false, 'mcpConnections.privacyOff'],
  ])('shows whether the privacy mode counts: %s', async (privacyMode, text) => {
    connections = [{ ...claude, privacyMode }];
    renderConnections();

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('says when an administrator has paused the application, and that the connection stays', async () => {
    connections = [
      { ...claude, clientPausedAt: '2026-12-17T10:00:00.000Z' },
      {
        ...claude,
        id: 'connection-2',
        clientId: 'mcp_chatgpt',
        clientName: 'ChatGPT',
      },
    ];
    renderConnections();

    const row = (await screen.findByText('Claude')).closest(
      'tr'
    ) as HTMLElement;
    const other = screen.getByText('ChatGPT').closest('tr') as HTMLElement;

    expect(within(row).getByText('mcpConnections.paused')).toBeInTheDocument();
    expect(
      within(other).queryByText('mcpConnections.paused')
    ).not.toBeInTheDocument();
    expect(screen.getAllByText('mcpConnections.pausedInfo')).toHaveLength(1);
  });

  it('puts the paused mark before the name, where a long name cannot hide it, with the date on hover and focus', async () => {
    connections = [
      {
        ...claude,
        clientName: 'A very long name of an application that does not fit',
        clientPausedAt: '2026-12-17T10:00:00.000Z',
      },
    ];
    const { user } = renderConnections();

    const name = await screen.findByText(
      'A very long name of an application that does not fit'
    );
    const cell = name.closest('td') as HTMLElement;
    const mark = within(cell).getByText('mcpConnections.paused');

    expect(cell.textContent?.startsWith('mcpConnections.paused')).toBe(true);
    expect(cell.textContent).not.toContain('mcpConnections.pausedSince');

    await user.tab();
    while (
      !(document.activeElement as HTMLElement).contains(mark) &&
      document.activeElement !== document.body
    ) {
      await user.tab();
    }

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'mcpConnections.pausedSince'
    );
  });

  it('says nothing about pausing while the application runs', async () => {
    renderConnections();

    await screen.findByText('Claude');

    expect(screen.queryByText('mcpConnections.paused')).not.toBeInTheDocument();
    expect(
      screen.queryByText('mcpConnections.pausedInfo')
    ).not.toBeInTheDocument();
  });

  it('ends a connection after confirmation and takes it off the list', async () => {
    const { user } = renderConnections();

    await user.click(
      await screen.findByRole('button', { name: 'mcpConnections.endFor' })
    );

    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('mcpConnections.endText')
    ).toBeInTheDocument();
    expect(ended).not.toHaveBeenCalled();

    await user.click(
      within(dialog).getByRole('button', { name: 'mcpConnections.end' })
    );

    await waitFor(() => expect(ended).toHaveBeenCalledWith('connection-1'));
    expect(await screen.findByText('mcpConnections.empty')).toBeInTheDocument();
  });

  it('cannot be cancelled any more while the connection is being ended', async () => {
    const { user } = renderConnections([listMock, { ...endMock, delay: 600 }]);

    await user.click(
      await screen.findByRole('button', { name: 'mcpConnections.endFor' })
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'mcpConnections.end',
      })
    );

    expect(
      screen.getByRole('button', { name: 'mcpClients.panels.cancel' })
    ).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(ended).toHaveBeenCalledWith('connection-1'));
  });

  it('takes a connection off the list that was already ended elsewhere', async () => {
    const { user } = renderConnections([
      listMock,
      {
        request: { query: EndMcpConnectionDocument, variables: () => true },
        result: () => {
          connections = [];

          return { errors: [{ message: 'MCP connection not found' }] };
        },
      } as MockLink.MockedResponse,
    ]);

    await user.click(
      await screen.findByRole('button', { name: 'mcpConnections.endFor' })
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'mcpConnections.end',
      })
    );

    expect(await screen.findByText('mcpConnections.empty')).toBeInTheDocument();
  });

  it('puts the focus on the list once the connection is gone', async () => {
    const { user } = renderConnections();

    await user.click(
      await screen.findByRole('button', { name: 'mcpConnections.endFor' })
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'mcpConnections.end',
      })
    );

    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toContainElement(
        screen.getByText('mcpConnections.empty')
      );
    });
  });

  it('does not say nothing is connected when the list does not load', async () => {
    renderConnections([failingListMock]);

    expect(
      await screen.findByText('mcpConnections.loadFailed')
    ).toBeInTheDocument();
    expect(screen.queryByText('mcpConnections.empty')).not.toBeInTheDocument();
  });

  it('says so when nothing is connected', async () => {
    connections = [];
    renderConnections();

    expect(await screen.findByText('mcpConnections.empty')).toBeInTheDocument();
  });

  it('puts the explanation under the title, where a long one cannot squeeze the title', async () => {
    renderConnections();

    const title = await screen.findByRole('heading', {
      name: 'mcpConnections.title',
    });
    const info = screen.getByText('mcpConnections.info');

    expect(info.parentElement).toBe(title.parentElement);
    expect(getComputedStyle(title.parentElement as HTMLElement)).toHaveProperty(
      'flexDirection',
      'column'
    );
  });
});
