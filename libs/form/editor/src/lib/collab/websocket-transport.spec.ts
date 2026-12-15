import { CombinedGraphQLErrors } from '@apollo/client';
import {
  CreateCollabTicketDocument,
  liveCollabConnection,
  LocalStorageKey,
} from '@wepublish/editor/api';
import {
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import * as decoding from 'lib0/decoding';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import { COLLAB_PROTOCOL, websocketTransport } from './websocket-transport';

const providers = vi.hoisted(() => [] as FakeProvider[]);
const mutate = vi.hoisted(() => vi.fn());

type FakeProvider = {
  url: string;
  room: string;
  options: {
    params: Record<string, string>;
    WebSocketPolyfill: new (url: string) => unknown;
    disableBc: boolean;
    connect: boolean;
  };
  listeners: Map<string, (...args: unknown[]) => void>;
  awareness: Awareness;
  ws: { readyState: number; OPEN: number; send: ReturnType<typeof vi.fn> };
  wsconnected: boolean;
  echoed: number;
  emit: (event: string, ...args: unknown[]) => void;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

vi.mock('y-websocket', async importActual => {
  const { Awareness } = await import('y-protocols/awareness');

  return {
    ...(await importActual<typeof import('y-websocket')>()),
    WebsocketProvider: class {
      listeners = new Map<string, (...args: unknown[]) => void>();
      awareness: Awareness;
      ws = { readyState: 1, OPEN: 1, send: vi.fn() };
      wsconnected = true;
      echoed = 0;
      connect = vi.fn();
      disconnect = vi.fn();
      destroy = vi.fn();
      _awarenessUpdateHandler = () => {
        this.echoed += 1;
      };

      constructor(
        public url: string,
        public room: string,
        doc: Y.Doc,
        public options: FakeProvider['options']
      ) {
        this.awareness = new Awareness(doc);
        this.awareness.on('update', this._awarenessUpdateHandler);
        providers.push(this as unknown as FakeProvider);
      }

      on(event: string, listener: (...args: unknown[]) => void) {
        this.listeners.set(event, listener);
      }

      emit(event: string, ...args: unknown[]) {
        this.listeners.get(event)?.(...args);
      }
    },
  };
});

const sentTickets = (provider: FakeProvider | undefined) =>
  (provider?.ws.send.mock.calls ?? []).flatMap(([data]) => {
    const decoder = decoding.createDecoder(data as Uint8Array);

    return decoding.readVarUint(decoder) === COLLAB_TICKET_MESSAGE ?
        [decoding.readVarString(decoder)]
      : [];
  });

const ticket = (value: string) => ({ data: { createCollabTicket: value } });

const settle = () => new Promise(resolve => setTimeout(resolve));

const sentClients = (provider: FakeProvider | undefined) =>
  (provider?.ws.send.mock.calls ?? []).map(([data]) => {
    const outer = decoding.createDecoder(data as Uint8Array);

    expect(decoding.readVarUint(outer)).toBe(1);

    const update = decoding.createDecoder(decoding.readVarUint8Array(outer));
    const count = decoding.readVarUint(update);
    const clients: number[] = [];

    for (let i = 0; i < count; i++) {
      clients.push(decoding.readVarUint(update));
      decoding.readVarUint(update);
      decoding.readVarString(update);
    }

    return clients;
  });

vi.mock('@wepublish/editor/api', async importActual => ({
  ...(await importActual<typeof import('@wepublish/editor/api')>()),
  getSettings: () => ({ collabURL: 'wss://collab.example.org' }),
  getApiClientV2: () => ({ mutate }),
}));

describe('websocketTransport', () => {
  const OriginalWebSocket = globalThis.WebSocket;
  const opened: { url: string; protocols: unknown }[] = [];

  beforeEach(() => {
    providers.length = 0;
    opened.length = 0;
    localStorage.clear();
    mutate.mockReset();
    mutate.mockResolvedValue(ticket('ticket'));
    globalThis.WebSocket = class {
      constructor(url: string, protocols?: unknown) {
        opened.push({ url, protocols });
      }
    } as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = OriginalWebSocket;
    vi.useRealTimers();
  });

  it('does not connect without a session', () => {
    expect(websocketTransport('tag:1', new Y.Doc(), vi.fn())).toBeNull();
    expect(providers).toHaveLength(0);
    expect(mutate).not.toHaveBeenCalled();
  });

  it('joins the room once the API signed a ticket for it, and sends the ticket instead of the session token', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    mutate.mockResolvedValueOnce(ticket('first'));

    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;

    expect(provider).toMatchObject({
      url: 'wss://collab.example.org/v1',
      room: 'collab',
      options: { params: { room: 'tag:1' }, disableBc: true, connect: false },
    });
    expect(connection?.awareness).toBe(provider?.awareness);
    expect(provider?.connect).not.toHaveBeenCalled();

    await settle();
    new (provider?.options.WebSocketPolyfill ?? Object)('wss://x');

    expect(mutate).toHaveBeenCalledWith({
      mutation: CreateCollabTicketDocument,
      variables: { room: 'tag:1' },
    });
    expect(provider?.connect).toHaveBeenCalledTimes(1);
    expect(opened).toEqual([
      { url: 'wss://x', protocols: [COLLAB_PROTOCOL, 'first'] },
    ]);
  });

  it('renews the ticket every minute, in the open socket and for the next one', async () => {
    vi.useFakeTimers();
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    mutate
      .mockResolvedValueOnce(ticket('first'))
      .mockResolvedValueOnce(ticket('second'));

    websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;
    await vi.advanceTimersByTimeAsync(59_000);

    expect(sentTickets(provider)).toEqual([]);

    await vi.advanceTimersByTimeAsync(1_000);
    new (provider?.options.WebSocketPolyfill ?? Object)('wss://x');

    expect(sentTickets(provider)).toEqual(['second']);
    expect(opened).toEqual([
      { url: 'wss://x', protocols: [COLLAB_PROTOCOL, 'second'] },
    ]);
    expect(provider?.connect).toHaveBeenCalledTimes(1);
  });

  it('fetches a new ticket at once when the server says the old one expired', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');

    websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;
    await settle();

    provider?.emit('connection-close', { code: 1006 });
    await settle();
    expect(mutate).toHaveBeenCalledTimes(1);

    provider?.emit('connection-close', { code: COLLAB_TICKET_EXPIRED });
    await settle();
    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it('gives up once the API refuses a ticket', async () => {
    vi.useFakeTimers();
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    mutate
      .mockResolvedValueOnce(ticket('first'))
      .mockRejectedValueOnce(
        new CombinedGraphQLErrors({ errors: [{ message: 'Forbidden' }] })
      );
    const onUnavailable = vi.fn();

    websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    const [provider] = providers;
    await vi.advanceTimersByTimeAsync(60_000);

    expect(provider?.disconnect).toHaveBeenCalledTimes(1);
    expect(onUnavailable).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(180_000);

    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it('keeps going on the old ticket while the API cannot be reached', async () => {
    vi.useFakeTimers();
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    mutate
      .mockResolvedValueOnce(ticket('first'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(ticket('third'));
    const onUnavailable = vi.fn();

    websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    const [provider] = providers;
    await vi.advanceTimersByTimeAsync(120_000);

    expect(provider?.disconnect).not.toHaveBeenCalled();
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(sentTickets(provider)).toEqual(['third']);
  });

  it('is unavailable when it cannot get a first ticket', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    mutate.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const onUnavailable = vi.fn();

    websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    const [provider] = providers;
    await settle();

    expect(provider?.connect).not.toHaveBeenCalled();
    expect(onUnavailable).toHaveBeenCalledTimes(1);
  });

  it('does not connect when destroyed before the first ticket arrives', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    const onUnavailable = vi.fn();

    websocketTransport('tag:1', new Y.Doc(), onUnavailable)?.destroy();
    const [provider] = providers;
    await settle();

    expect(provider?.connect).not.toHaveBeenCalled();
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it('reports a terminal close and destroys the provider', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'token');

    const onUnavailable = vi.fn();
    const connection = websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    const [provider] = providers;

    provider?.listeners.get('closed')?.();
    await settle();
    connection?.destroy();

    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(provider?.destroy).toHaveBeenCalledTimes(1);
  });

  it('tells the editor how its live connection is doing until it is destroyed', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'token');

    const before = liveCollabConnection();
    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;
    await settle();

    provider?.emit('status', { status: 'connected' });
    expect(liveCollabConnection()).toBe(before);

    provider?.emit('sync', true);
    expect(liveCollabConnection()).toMatchObject({ state: 'connected' });

    provider?.emit('connection-close', { code: COLLAB_TICKET_EXPIRED });
    provider?.emit('connection-close', null);
    expect(liveCollabConnection()).toMatchObject({ state: 'connected' });

    provider?.emit('connection-close', { code: 1013 });
    expect(liveCollabConnection()).toMatchObject({
      state: 'failing',
      cause: 1013,
      lastSuccessAt: expect.any(Date),
    });

    provider?.listeners.get('closed')?.({ code: 4429 });
    expect(liveCollabConnection()).toMatchObject({
      state: 'failing',
      cause: 4429,
    });

    connection?.destroy();
    expect(liveCollabConnection()).toBe(before);
  });

  it('resolves synced only once the provider reports a completed sync', async () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'token');

    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;
    const synced = vi.fn();

    void connection?.synced.then(synced);
    provider?.emit('sync', false);
    await Promise.resolve();

    expect(synced).not.toHaveBeenCalled();

    provider?.emit('sync', true);
    await Promise.resolve();

    expect(synced).toHaveBeenCalledTimes(1);
  });

  it('sends only the local awareness state, never echoes of remote ones', () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'token');

    websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;
    const remote = new Awareness(new Y.Doc());

    remote.setLocalState({ focus: 'title' });
    provider?.ws.send.mockClear();

    const states = provider?.awareness.getStates();

    states?.set(remote.clientID, { focus: 'title' });
    provider?.awareness.emit('update', [
      { added: [remote.clientID], updated: [], removed: [] },
      'remote',
    ]);

    expect(provider?.ws.send).not.toHaveBeenCalled();
    expect(provider?.echoed).toBe(0);
  });

  it('throttles local awareness updates and flushes the last one', () => {
    vi.useFakeTimers();
    localStorage.setItem(LocalStorageKey.SessionToken, 'token');

    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;
    const awareness = provider?.awareness;

    provider?.ws.send.mockClear();
    awareness?.setLocalStateField('cursor', 1);
    awareness?.setLocalStateField('cursor', 2);
    awareness?.setLocalStateField('cursor', 3);

    expect(sentClients(provider)).toEqual([[awareness?.clientID]]);

    vi.advanceTimersByTime(50);

    expect(sentClients(provider)).toEqual([
      [awareness?.clientID],
      [awareness?.clientID],
    ]);

    vi.advanceTimersByTime(200);

    expect(provider?.ws.send).toHaveBeenCalledTimes(2);

    awareness?.setLocalStateField('cursor', 4);
    awareness?.setLocalStateField('cursor', 5);
    connection?.destroy();
    vi.advanceTimersByTime(200);

    expect(provider?.ws.send).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it('does not send while disconnected', () => {
    localStorage.setItem(LocalStorageKey.SessionToken, 'token');

    websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;

    provider?.ws.send.mockClear();

    if (provider !== undefined) {
      provider.wsconnected = false;
    }

    provider?.awareness.setLocalStateField('cursor', 1);

    expect(provider?.ws.send).not.toHaveBeenCalled();
  });
});
