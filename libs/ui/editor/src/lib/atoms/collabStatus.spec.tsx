import { createTheme, ThemeProvider } from '@mui/material';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { reportCollabConnection } from '@wepublish/editor/api';
import {
  COLLAB_ONLINE_MESSAGE,
  COLLAB_ONLINE_ROOM,
  COLLAB_PROTOCOL,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';

import { CollabStatus } from './collabStatus';

const settings = vi.hoisted(() => ({ collabURL: '' as string | undefined }));
const createTicket = vi.hoisted(() => vi.fn());

vi.mock('@wepublish/editor/api', async importActual => ({
  ...(await importActual<typeof import('@wepublish/editor/api')>()),
  getSettings: () => settings,
}));

vi.mock('@apollo/client/react', () => ({
  useMutation: () => [createTicket],
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count === undefined ? key : `${key}:${options.count}`,
  }),
}));

class FakeSocket {
  static OPEN = 1;
  readyState = 0;
  binaryType = '';
  sent: Uint8Array[] = [];
  closedWith?: number;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: ArrayBuffer }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;

  constructor(
    public url: string,
    public protocols: unknown
  ) {
    sockets.push(this);
  }

  send(data: Uint8Array) {
    this.sent.push(data);
  }

  close(code?: number) {
    this.closedWith = code;
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  news(value: unknown) {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, COLLAB_ONLINE_MESSAGE);
    encoding.writeVarString(encoder, JSON.stringify(value));
    this.onmessage?.({
      data: encoding.toUint8Array(encoder).buffer as ArrayBuffer,
    });
  }

  frames() {
    return this.sent.map(data => {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);

      return type === COLLAB_ONLINE_MESSAGE ?
          {
            area: decoding.readVarString(decoder),
            active: decoding.readVarUint(decoder) === 1,
          }
        : { ticket: decoding.readVarString(decoder), type };
    });
  }
}

const sockets: FakeSocket[] = [];
const OriginalWebSocket = globalThis.WebSocket;

const renderStatus = (area = 'navbar.articles') => {
  const view = (next: string) => (
    <ThemeProvider theme={createTheme({ cssVariables: true })}>
      <CollabStatus area={next} />
    </ThemeProvider>
  );
  const result = render(view(area));

  return { ...result, moveTo: (next: string) => result.rerender(view(next)) };
};

const flush = () => act(() => vi.advanceTimersByTimeAsync(0));

const details = () => {
  fireEvent.click(screen.getByRole('button'));

  return screen.getByRole('tooltip').textContent;
};

const ada = {
  id: 'ada',
  name: 'Ada Lovelace',
  area: 'navbar.users',
  active: true,
};
const bob = {
  id: 'bob',
  name: 'Bob Tester',
  area: 'navbar.pages',
  active: false,
};
const me = { id: 'me', name: 'Me', area: 'navbar.articles', active: true };

const connected = async () => {
  const view = renderStatus();
  await flush();
  const [socket] = sockets;

  act(() => socket.open());
  act(() => socket.news({ self: 'me', people: [me, ada, bob], gone: [] }));

  return { ...view, socket };
};

describe('CollabStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sockets.length = 0;
    settings.collabURL = 'wss://collab.example.org/bajour';
    createTicket.mockReset();
    createTicket.mockResolvedValue({ data: { createCollabTicket: 'ticket' } });
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = OriginalWebSocket;
    vi.useRealTimers();
  });

  it('says collaboration is not configured without a collab url', async () => {
    settings.collabURL = undefined;
    renderStatus();
    await flush();

    expect(
      screen.getByRole('button', {
        name: 'collabChannel.short collabChannel.notConfigured',
      })
    ).toBeTruthy();
    expect(createTicket).not.toHaveBeenCalled();
  });

  it('joins the online room with a ticket and tells it where the editor is', async () => {
    renderStatus();

    expect(screen.getByText('collabChannel.connecting')).toBeTruthy();

    await flush();

    expect(createTicket).toHaveBeenCalledWith({
      variables: { room: COLLAB_ONLINE_ROOM },
    });
    expect(sockets).toMatchObject([
      {
        url: `wss://collab.example.org/bajour/v1/collab?room=${COLLAB_ONLINE_ROOM}`,
        protocols: [COLLAB_PROTOCOL, 'ticket'],
      },
    ]);

    act(() => sockets[0].open());

    expect(sockets[0].frames()).toEqual([
      { area: 'navbar.articles', active: true },
    ]);
  });

  it('counts and lists the others online, the active first', async () => {
    await connected();

    expect(screen.getByText('collabChannel.connected')).toBeTruthy();
    expect(screen.getByText('collabChannel.online:2')).toBeTruthy();

    const text = details();

    expect(text).toContain('Ada Lovelace');
    expect(text).toContain('navbar.users');
    expect(text).toContain('Bob Tester');
    expect(text).toContain('collabChannel.away');
    expect(text).not.toContain('Me');
    expect(text?.indexOf('Ada Lovelace')).toBeLessThan(
      text?.indexOf('Bob Tester') ?? 0
    );
  });

  it('says when nobody else is online', async () => {
    const { socket } = await connected();

    act(() => socket.news({ people: [], gone: ['ada', 'bob'] }));

    expect(screen.getByText('collabChannel.short')).toBeTruthy();
    expect(details()).toContain('collabChannel.nobody');
  });

  it('lists twenty people and counts the rest', async () => {
    const { socket } = await connected();
    const crowd = Array.from({ length: 25 }, (_, index) => ({
      id: `p${index}`,
      name: `Person ${String(index).padStart(2, '0')}`,
      area: '',
      active: true,
    }));

    act(() => socket.news({ people: crowd, gone: ['ada', 'bob'] }));

    const text = details();

    expect(screen.getByText('collabChannel.online:25')).toBeTruthy();
    expect(text).toContain('Person 19');
    expect(text).not.toContain('Person 20');
    expect(text).toContain('collabChannel.more:5');
  });

  it('follows the changes the server sends', async () => {
    const { socket } = await connected();

    act(() =>
      socket.news({
        people: [{ ...bob, active: true, area: 'navbar.events' }],
        gone: ['ada'],
      })
    );

    expect(screen.getByText('collabChannel.online:1')).toBeTruthy();
    expect(details()).not.toContain('Ada Lovelace');
  });

  it('reports a move to another area, at most every ten seconds', async () => {
    const { socket, moveTo } = await connected();

    moveTo('navbar.users');
    moveTo('navbar.pages');
    await flush();

    expect(socket.frames()).toHaveLength(1);

    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(socket.frames().at(-1)).toEqual({
      area: 'navbar.pages',
      active: true,
    });
    expect(socket.frames()).toHaveLength(2);
  });

  it('renews its ticket in the open socket every minute', async () => {
    const { socket } = await connected();
    createTicket.mockResolvedValue({ data: { createCollabTicket: 'fresh' } });

    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(socket.frames()).toContainEqual({
      ticket: 'fresh',
      type: COLLAB_TICKET_MESSAGE,
    });
  });

  it('comes back at once with a new ticket when its ticket expired', async () => {
    const { socket } = await connected();

    act(() => socket.onclose?.({ code: COLLAB_TICKET_EXPIRED }));
    await flush();

    expect(sockets).toHaveLength(2);
    expect(screen.getByText('collabChannel.connected')).toBeTruthy();
  });

  it.each([
    [4404, 'collabChannel.cause.4404', 1],
    [1006, 'collabChannel.cause.1006', 2],
    [4429, 'collabChannel.cause.other', 1],
  ])(
    'names the cause of a close with %i and retries only when it may help',
    async (code, cause, attempts) => {
      const { socket } = await connected();

      act(() => socket.onclose?.({ code }));

      expect(screen.getByText('collabChannel.failing')).toBeTruthy();
      expect(details()).toContain(cause);

      await act(() => vi.advanceTimersByTimeAsync(60_000));

      expect(sockets).toHaveLength(attempts);
    }
  );

  it('fails without a ticket', async () => {
    createTicket.mockRejectedValue(new Error('Forbidden'));
    renderStatus();
    await flush();

    expect(sockets).toHaveLength(0);
    expect(screen.getByText('collabChannel.failing')).toBeTruthy();
    expect(details()).toContain('collabChannel.cause.ticket');
  });

  it('leaves after a minute in the background and returns when shown again', async () => {
    const { socket } = await connected();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');

    visibility.mockReturnValue('hidden');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(socket.closedWith).toBe(1000);

    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flush();

    expect(sockets).toHaveLength(2);
    visibility.mockRestore();
  });

  it('shows the state of an open collaborative form over its own', async () => {
    const form = {};
    await connected();

    act(() => reportCollabConnection(form, { state: 'failing', cause: 1013 }));

    expect(screen.getByText('collabChannel.failing')).toBeTruthy();

    act(() => reportCollabConnection(form, undefined));

    expect(screen.getByText('collabChannel.connected')).toBeTruthy();
  });
});
