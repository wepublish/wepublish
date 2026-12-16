import { EditorAuthTokenStorageKey } from '@wepublish/editor/api';
import { deleteCookie, setCookie } from 'cookies-next';
import * as decoding from 'lib0/decoding';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import { COLLAB_PROTOCOL, websocketTransport } from './websocket-transport';

const providers = vi.hoisted(() => [] as FakeProvider[]);

type FakeProvider = {
  url: string;
  room: string;
  options: {
    params: Record<string, string>;
    WebSocketPolyfill: new (url: string) => unknown;
    disableBc: boolean;
  };
  listeners: Map<string, (...args: unknown[]) => void>;
  awareness: Awareness;
  ws: { readyState: number; OPEN: number; send: ReturnType<typeof vi.fn> };
  wsconnected: boolean;
  echoed: number;
  emit: (event: string, ...args: unknown[]) => void;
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
}));

const signIn = (token: string, storageKey = EditorAuthTokenStorageKey) =>
  setCookie(
    storageKey,
    JSON.stringify({
      __typename: 'SessionWithTokenWithoutUser',
      token,
      expiresAt: new Date('2030-01-01').toISOString(),
      createdAt: new Date('2026-01-01').toISOString(),
    })
  );

describe('websocketTransport', () => {
  const OriginalWebSocket = globalThis.WebSocket;
  const opened: { url: string; protocols: unknown }[] = [];

  beforeEach(() => {
    providers.length = 0;
    opened.length = 0;
    deleteCookie(EditorAuthTokenStorageKey);
    deleteCookie('auth.token');
    globalThis.WebSocket = class {
      constructor(url: string, protocols?: unknown) {
        opened.push({ url, protocols });
      }
    } as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = OriginalWebSocket;
  });

  it('does not connect without a session', () => {
    expect(websocketTransport('tag:1', new Y.Doc(), vi.fn())).toBeNull();
    expect(providers).toHaveLength(0);
  });

  it('does not connect with only the website session of the same host', () => {
    signIn('reader-token', 'auth.token');

    expect(websocketTransport('tag:1', new Y.Doc(), vi.fn())).toBeNull();
    expect(providers).toHaveLength(0);
  });

  it('joins the room and sends the current session token as a subprotocol', () => {
    signIn('first');

    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const [provider] = providers;

    expect(provider).toMatchObject({
      url: 'wss://collab.example.org/v1',
      room: 'collab',
      options: { params: { room: 'tag:1' }, disableBc: true },
    });
    expect(connection?.awareness).toBe(provider?.awareness);

    signIn('second');
    new (provider?.options.WebSocketPolyfill ?? Object)('wss://x');

    expect(opened).toEqual([
      { url: 'wss://x', protocols: [COLLAB_PROTOCOL, 'second'] },
    ]);
  });

  it('reports a terminal close and destroys the provider', () => {
    signIn('token');

    const onUnavailable = vi.fn();
    const connection = websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    const [provider] = providers;

    provider?.listeners.get('closed')?.();
    connection?.destroy();

    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(provider?.destroy).toHaveBeenCalledTimes(1);
  });

  it('resolves synced only once the provider reports a completed sync', async () => {
    signIn('token');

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
    signIn('token');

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
    signIn('token');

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
    signIn('token');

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
