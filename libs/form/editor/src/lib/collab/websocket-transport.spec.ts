import { CombinedGraphQLErrors } from '@apollo/client';
import {
  CollabRoomKeyDocument,
  CreateCollabTicketDocument,
  liveCollabConnection,
  LocalStorageKey,
} from '@wepublish/editor/api';
import {
  COLLAB_FRAME_BYTES,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
  CollabFromServer,
} from '@wepublish/permissions';
import * as decoding from 'lib0/decoding';
import * as Y from 'yjs';

import { COLLAB_PROTOCOL, websocketTransport } from './websocket-transport';

const mutate = vi.hoisted(() => vi.fn());
const query = vi.hoisted(() => vi.fn());

vi.mock('@wepublish/editor/api', async importActual => ({
  ...(await importActual<typeof import('@wepublish/editor/api')>()),
  getSettings: () => ({ collabURL: 'wss://collab.example.org/bajour' }),
  getApiClientV2: () => ({ mutate, query }),
}));

const KEY = Buffer.alloc(32, 7).toString('base64url');

const TIMERS: Parameters<typeof vi.useFakeTimers>[0] = {
  toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
};

const jwt = (claims: Record<string, unknown>) =>
  `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

const ticket = (sub = 'zoe', name = 'Zoë Müller') => jwt({ sub, name });

const ticketAnswer = (value: string) => ({
  data: { createCollabTicket: value },
});

class FakeSocket {
  static readonly OPEN = 1;
  readonly OPEN = 1;
  readyState = 0;
  binaryType = 'blob';
  sent: Uint8Array[] = [];
  closedWith?: number;
  onmessage?: (event: { data: ArrayBuffer }) => void;
  onclose?: (event: { code: number }) => void;

  constructor(
    readonly url: string,
    readonly protocols: string[]
  ) {
    sockets.push(this);
  }

  send(data: Uint8Array) {
    this.sent.push(data);
  }

  close(code = 1000) {
    this.closedWith ??= code;
    this.readyState = 3;
  }

  open() {
    this.readyState = 1;
  }

  welcome() {
    this.open();
    this.onmessage?.({
      data: new Uint8Array([CollabFromServer.Welcome, 0]).buffer,
    });
  }

  serverClose(code: number) {
    this.readyState = 3;
    this.onclose?.({ code });
  }

  tickets() {
    return this.sent.flatMap(data => {
      const decoder = decoding.createDecoder(data);

      return decoding.readVarUint(decoder) === COLLAB_TICKET_MESSAGE ?
          [decoding.readVarString(decoder)]
        : [];
    });
  }
}

const sockets: FakeSocket[] = [];

const settle = async () => {
  for (let i = 0; i < 10; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

describe('websocketTransport', () => {
  const OriginalWebSocket = globalThis.WebSocket;

  beforeEach(() => {
    sockets.length = 0;
    localStorage.clear();
    localStorage.setItem(LocalStorageKey.SessionToken, 'session');
    mutate.mockReset();
    mutate.mockResolvedValue(ticketAnswer(ticket()));
    query.mockReset();
    query.mockResolvedValue({ data: { collabRoomKey: KEY } });
    globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  });

  afterEach(() => {
    globalThis.WebSocket = OriginalWebSocket;
    vi.useRealTimers();
  });

  it('does not connect without a session', () => {
    localStorage.clear();

    expect(websocketTransport('tag:1', new Y.Doc(), vi.fn())).toBeNull();
    expect(mutate).not.toHaveBeenCalled();
  });

  it('opens the room once the API signed a ticket and handed out the room key, with the ticket instead of the session token', async () => {
    const first = ticket();
    mutate.mockResolvedValueOnce(ticketAnswer(first));

    websocketTransport('tag:1', new Y.Doc(), vi.fn());

    expect(sockets).toHaveLength(0);
    await settle();

    expect(mutate).toHaveBeenCalledWith({
      mutation: CreateCollabTicketDocument,
      variables: { room: 'tag:1' },
    });
    expect(query).toHaveBeenCalledWith({
      query: CollabRoomKeyDocument,
      variables: { room: 'tag:1' },
      fetchPolicy: 'no-cache',
    });
    expect(sockets).toHaveLength(1);
    expect(sockets[0]).toMatchObject({
      url: 'wss://collab.example.org/bajour/v1/collab?room=tag%3A1',
      protocols: [COLLAB_PROTOCOL, first],
      binaryType: 'arraybuffer',
    });
  });

  it('knows whom its ticket names, and nobody before', async () => {
    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());

    expect(connection?.self()).toBeUndefined();
    await settle();

    expect(connection?.self()).toEqual({ id: 'zoe', name: 'Zoë Müller' });
  });

  it('is unavailable with a ticket it cannot read, without the key, or without a first ticket', async () => {
    for (const fail of [
      () => mutate.mockResolvedValueOnce(ticketAnswer('not-a-jwt')),
      () =>
        query.mockRejectedValueOnce(
          new CombinedGraphQLErrors({ errors: [{ message: 'Forbidden' }] })
        ),
      () => mutate.mockRejectedValueOnce(new TypeError('Failed to fetch')),
    ]) {
      sockets.length = 0;
      fail();
      const onUnavailable = vi.fn();

      websocketTransport('tag:1', new Y.Doc(), onUnavailable);
      await settle();

      expect(sockets).toHaveLength(0);
      expect(onUnavailable).toHaveBeenCalledTimes(1);
    }
  });

  it('resolves synced and reports the connection once the room welcomed it', async () => {
    const before = liveCollabConnection();
    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    const synced = vi.fn();
    void connection?.synced.then(synced);
    await settle();

    sockets[0].open();
    await settle();
    expect(synced).not.toHaveBeenCalled();
    expect(liveCollabConnection()).toBe(before);

    sockets[0].welcome();
    await settle();

    expect(synced).toHaveBeenCalledTimes(1);
    expect(liveCollabConnection()).toMatchObject({ state: 'connected' });

    connection?.destroy();
    expect(liveCollabConnection()).toBe(before);
  });

  it('renews the ticket every minute, in the open socket and for the next one', async () => {
    vi.useFakeTimers(TIMERS);
    const second = ticket('zoe', 'Zoë');
    mutate
      .mockResolvedValueOnce(ticketAnswer(ticket()))
      .mockResolvedValueOnce(ticketAnswer(second));

    websocketTransport('tag:1', new Y.Doc(), vi.fn());
    await settle();
    sockets[0].welcome();
    await settle();

    vi.advanceTimersByTime(59_000);
    await settle();
    expect(sockets[0].tickets()).toEqual([]);

    vi.advanceTimersByTime(1_000);
    await settle();
    expect(sockets[0].tickets()).toEqual([second]);

    sockets[0].serverClose(1006);
    vi.advanceTimersByTime(3_000);
    expect(sockets[1]?.protocols).toEqual([COLLAB_PROTOCOL, second]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('fetches a new ticket and comes back with it when the server says the old one expired', async () => {
    vi.useFakeTimers(TIMERS);
    const fresh = ticket('zoe', 'Fresh');
    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    await settle();
    sockets[0].welcome();
    await settle();
    mutate.mockResolvedValueOnce(ticketAnswer(fresh));

    sockets[0].serverClose(COLLAB_TICKET_EXPIRED);
    await settle();
    vi.advanceTimersByTime(3_000);

    expect(mutate).toHaveBeenCalledTimes(2);
    expect(sockets[1]?.protocols).toEqual([COLLAB_PROTOCOL, fresh]);
    expect(liveCollabConnection()).toMatchObject({ state: 'connected' });
    connection?.destroy();
  });

  it('comes back after a broken connection, waiting longer each time, and reports it', async () => {
    vi.useFakeTimers(TIMERS);
    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    await settle();
    sockets[0].welcome();
    await settle();

    sockets[0].serverClose(1013);
    expect(liveCollabConnection()).toMatchObject({
      state: 'failing',
      cause: 1013,
      lastSuccessAt: expect.any(Date),
    });
    vi.advanceTimersByTime(99);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);

    sockets[1].serverClose(1006);
    vi.advanceTimersByTime(199);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(3);

    for (let i = 0; i < 10; i++) {
      sockets.at(-1)?.serverClose(1006);
      vi.advanceTimersByTime(2_500);
    }
    expect(sockets).toHaveLength(13);
    connection?.destroy();
  });

  it('gives up for good on a close that says retrying is pointless', async () => {
    vi.useFakeTimers(TIMERS);
    const onUnavailable = vi.fn();
    const connection = websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    await settle();

    sockets[0].serverClose(4429);
    vi.advanceTimersByTime(180_000);
    await settle();

    expect(onUnavailable).toHaveBeenCalledTimes(1);
    expect(liveCollabConnection()).toMatchObject({
      state: 'failing',
      cause: 4429,
    });
    expect(sockets).toHaveLength(1);
    expect(mutate).toHaveBeenCalledTimes(1);
    connection?.destroy();
  });

  it('gives up once the API refuses a ticket', async () => {
    vi.useFakeTimers(TIMERS);
    mutate
      .mockResolvedValueOnce(ticketAnswer(ticket()))
      .mockRejectedValueOnce(
        new CombinedGraphQLErrors({ errors: [{ message: 'Forbidden' }] })
      );
    const onUnavailable = vi.fn();

    websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    await settle();
    vi.advanceTimersByTime(60_000);
    await settle();

    expect(sockets[0].closedWith).toBeDefined();
    expect(onUnavailable).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(180_000);
    await settle();
    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it('keeps going on the old ticket while the API cannot be reached', async () => {
    vi.useFakeTimers(TIMERS);
    const third = ticket('zoe', 'Third');
    mutate
      .mockResolvedValueOnce(ticketAnswer(ticket()))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(ticketAnswer(third));
    const onUnavailable = vi.fn();

    const connection = websocketTransport('tag:1', new Y.Doc(), onUnavailable);
    await settle();
    sockets[0].welcome();
    for (let i = 0; i < 2; i++) {
      vi.advanceTimersByTime(60_000);
      await settle();
    }

    expect(sockets[0].closedWith).toBeUndefined();
    expect(onUnavailable).not.toHaveBeenCalled();
    expect(sockets[0].tickets()).toEqual([third]);
    connection?.destroy();
  });

  it('does not connect when destroyed before the first ticket arrives', async () => {
    const onUnavailable = vi.fn();

    websocketTransport('tag:1', new Y.Doc(), onUnavailable)?.destroy();
    await settle();

    expect(sockets).toHaveLength(0);
    expect(onUnavailable).not.toHaveBeenCalled();
  });

  it('closes its socket on destroy and does not come back', async () => {
    vi.useFakeTimers(TIMERS);
    const connection = websocketTransport('tag:1', new Y.Doc(), vi.fn());
    await settle();
    sockets[0].welcome();

    connection?.destroy();
    sockets[0].serverClose(1006);
    vi.advanceTimersByTime(180_000);
    await settle();

    expect(sockets[0].closedWith).toBe(1000);
    expect(sockets).toHaveLength(1);
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it('stops working together once the document no longer fits in a frame', async () => {
    const onUnavailable = vi.fn();
    const doc = new Y.Doc();
    const connection = websocketTransport('tag:1', doc, onUnavailable);
    await settle();
    sockets[0].welcome();
    await settle();

    doc.getMap('draft').set('title', 'x'.repeat(COLLAB_FRAME_BYTES));

    await vi.waitFor(() => expect(onUnavailable).toHaveBeenCalledTimes(1));
    expect(liveCollabConnection()).toMatchObject({
      state: 'failing',
      cause: 4413,
    });
    expect(
      sockets[0].sent.every(data => data.byteLength <= COLLAB_FRAME_BYTES)
    ).toBe(true);
    connection?.destroy();
  });

  it('sends nothing to a socket that is not open', async () => {
    const doc = new Y.Doc();
    const connection = websocketTransport('tag:1', doc, vi.fn());
    await settle();
    sockets[0].welcome();
    await settle();
    const sent = sockets[0].sent.length;

    sockets[0].readyState = 3;
    doc.getMap('draft').set('title', '"late"');
    await settle();

    expect(sockets[0].sent).toHaveLength(sent);
    connection?.destroy();
  });
});
