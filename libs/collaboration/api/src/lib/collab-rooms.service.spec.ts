import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { COLLAB_TICKET_MESSAGE } from '@wepublish/permissions';
import { CloseCode } from './close-codes';
import {
  CollabConnection,
  CollabLimits,
  CollabRooms,
  MessageType,
} from './collab-rooms.service';

vi.mock('yjs', async importActual => {
  const actual = await importActual<typeof import('yjs')>();
  return {
    ...actual,
    encodeStateAsUpdate: vi.fn(actual.encodeStateAsUpdate),
  };
});

const SERVER = 'server';

class FakeSocket {
  closed?: number;
  received: Uint8Array[] = [];
  onFrame?: (data: Uint8Array) => void;

  send(data: Uint8Array) {
    this.received.push(data);
    this.onFrame?.(data);
  }

  close(code: number) {
    this.closed ??= code;
  }
}

const frame = (write: (encoder: encoding.Encoder) => void) => {
  const encoder = encoding.createEncoder();
  write(encoder);
  return encoding.toUint8Array(encoder);
};

const awarenessFrame = (
  entries: { clientID: number; clock: number; state: unknown }[]
) =>
  frame(encoder => {
    encoding.writeVarUint(encoder, MessageType.Awareness);
    const update = encoding.createEncoder();
    encoding.writeVarUint(update, entries.length);
    for (const { clientID, clock, state } of entries) {
      encoding.writeVarUint(update, clientID);
      encoding.writeVarUint(update, clock);
      encoding.writeVarString(update, JSON.stringify(state));
    }
    encoding.writeVarUint8Array(encoder, encoding.toUint8Array(update));
  });

function connect(
  rooms: CollabRooms,
  identity = { id: 'user-a', name: 'Ada' },
  room = 'tag:abc',
  doc = new Y.Doc(),
  tenant = 'test'
) {
  const socket = new FakeSocket();
  const awareness = new awarenessProtocol.Awareness(doc);
  awareness.setLocalState(null);
  const conn: CollabConnection = { socket, tenant, room, identity };
  const send = (data: Uint8Array) => {
    if (socket.closed === undefined) {
      rooms.receive(conn, data);
    }
  };

  socket.onFrame = data => {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);

    if (type === MessageType.Sync) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MessageType.Sync);
      syncProtocol.readSyncMessage(decoder, encoder, doc, SERVER);
      if (encoding.length(encoder) > 1) {
        send(encoding.toUint8Array(encoder));
      }
    } else if (type === MessageType.Awareness) {
      awarenessProtocol.applyAwarenessUpdate(
        awareness,
        decoding.readVarUint8Array(decoder),
        SERVER
      );
    }
  };

  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== SERVER) {
      send(
        frame(encoder => {
          encoding.writeVarUint(encoder, MessageType.Sync);
          syncProtocol.writeUpdate(encoder, update);
        })
      );
    }
  });

  awareness.on(
    'update',
    (
      { added, updated, removed }: Record<string, number[]>,
      origin: unknown
    ) => {
      if (origin === SERVER) {
        return;
      }
      const changed = [...added, ...updated, ...removed];
      send(
        frame(encoder => {
          encoding.writeVarUint(encoder, MessageType.Awareness);
          encoding.writeVarUint8Array(
            encoder,
            awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
          );
        })
      );
    }
  );

  const code = rooms.join(conn);

  if (code === undefined) {
    send(
      frame(encoder => {
        encoding.writeVarUint(encoder, MessageType.Sync);
        syncProtocol.writeSyncStep1(encoder, doc);
      })
    );
  }

  return { socket, doc, awareness, conn, code, send };
}

const syncUpdate = (update: Uint8Array) =>
  frame(encoder => {
    encoding.writeVarUint(encoder, MessageType.Sync);
    syncProtocol.writeUpdate(encoder, update);
  });

const detached = (clientID: number, bytes: number) => {
  const doc = new Y.Doc();
  doc.clientID = clientID;
  const text = doc.getText('t');
  text.insert(0, 'x');
  const before = Y.encodeStateVector(doc);
  text.insert(1, 'y'.repeat(bytes));
  return Y.encodeStateAsUpdate(doc, before);
};

const remoteStates = (awareness: awarenessProtocol.Awareness) =>
  [...awareness.getStates()]
    .filter(([clientID]) => clientID !== awareness.clientID)
    .map(([, state]) => state);

describe('CollabRooms', () => {
  let rooms: CollabRooms;

  beforeEach(() => {
    rooms = new CollabRooms();
  });

  afterEach(() => {
    rooms.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('converges a draft written before and after the handshake', () => {
    const early = new Y.Doc();
    early.getMap('draft').set('title', '"before"');
    const a = connect(rooms, undefined, undefined, early);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    expect(b.doc.getMap('draft').get('title')).toBe('"before"');

    b.doc.getMap('draft').set('lead', '"after"');

    expect(a.doc.getMap('draft').toJSON()).toEqual({
      title: '"before"',
      lead: '"after"',
    });
  });

  it('keeps rooms apart', () => {
    const a = connect(rooms, undefined, 'tag:one');
    const b = connect(rooms, undefined, 'tag:two');

    a.doc.getMap('draft').set('title', '"one"');

    expect(b.doc.getMap('draft').get('title')).toBeUndefined();
  });

  it('keeps the same room in two tenants apart', () => {
    const a = connect(rooms, undefined, undefined, undefined, 'bajour');
    const b = connect(rooms, undefined, undefined, undefined, 'tsri');

    a.doc.getMap('draft').set('title', '"one"');
    a.awareness.setLocalState({ focus: 'title' });

    expect(rooms.size).toBe(2);
    expect(b.doc.getMap('draft').get('title')).toBeUndefined();
    expect(remoteStates(b.awareness)).toEqual([]);
  });

  it('stamps the session user over whatever the client claims', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    a.awareness.setLocalState({
      user: { id: 'evil', name: 'Mallory' },
      focus: 'title',
      color: 'red',
    });

    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title' },
    ]);
  });

  it('echoes awareness back to the sender', () => {
    const a = connect(rooms);

    a.awareness.setLocalState({ focus: 'title' });

    const echoed = a.socket.received.some(data => {
      const decoder = decoding.createDecoder(data);
      return decoding.readVarUint(decoder) === MessageType.Awareness;
    });
    expect(echoed).toBe(true);
  });

  it('drops a focus that is not a short string', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    a.awareness.setLocalState({ focus: 'x'.repeat(201) });
    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: null },
    ]);

    a.awareness.setLocalState({ focus: { nested: true } });
    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: null },
    ]);
  });

  it('forwards a well-formed cursor and still stamps the user', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const cursor = {
      anchor: {
        type: null,
        tname: null,
        item: { client: 7, clock: 12 },
        assoc: 0,
      },
      head: {
        type: { client: 5, clock: 0 },
        tname: null,
        item: null,
        assoc: -1,
      },
    };

    a.awareness.setLocalState({ focus: 'title', cursor });

    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title', cursor },
    ]);
  });

  it('forwards cursors Yjs anchors inside a nested text', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const doc = new Y.Doc();
    const text = new Y.Text();

    doc.getMap('shared').set('title', text);
    text.insert(0, 'hello');

    const relative = (index: number, assoc: number) =>
      JSON.parse(
        JSON.stringify(
          Y.createRelativePositionFromTypeIndex(text, index, assoc)
        )
      );
    const cursor = { anchor: relative(2, 0), head: relative(3, -1) };

    expect(cursor.anchor.type).not.toBeNull();
    expect(cursor.anchor.item).not.toBeNull();

    a.awareness.setLocalState({ focus: 'title', cursor });

    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title', cursor },
    ]);
  });

  it('strips unknown cursor keys and drops malformed cursors', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    a.awareness.setLocalState({
      focus: 'title',
      cursor: {
        anchor: {
          item: { client: 1, clock: 2, extra: 1 },
          assoc: 0,
          evil: 'x',
        },
        head: { item: { client: 1, clock: 3 } },
        color: 'red',
      },
    });
    expect(remoteStates(b.awareness)).toEqual([
      {
        user: { id: 'user-a', name: 'Ada' },
        focus: 'title',
        cursor: {
          anchor: { item: { client: 1, clock: 2 }, assoc: 0 },
          head: { item: { client: 1, clock: 3 } },
        },
      },
    ]);

    const position = (item: unknown) => ({ anchor: { item }, head: { item } });

    for (const cursor of [
      position({ client: 1, clock: '2' }),
      position({ client: -1, clock: 2 }),
      position({ client: 1.5, clock: 2 }),
      { anchor: { tname: 'x'.repeat(201) }, head: { tname: 'a' } },
      { anchor: { assoc: 0.5 }, head: {} },
      { anchor: {} },
      { anchor: {}, head: {} },
      { anchor: { assoc: 0 }, head: { assoc: 0 } },
      { anchor: { type: null, item: null }, head: { type: null, item: null } },
      { anchor: { tname: 'x1' }, head: { tname: 'x2' } },
      {
        anchor: { tname: 'shared', item: { client: 1, clock: 2 } },
        head: { item: { client: 1, clock: 3 } },
      },
      'cursor',
    ]) {
      a.awareness.setLocalState({ focus: 'title', cursor });
      expect(remoteStates(b.awareness)).toEqual([
        { user: { id: 'user-a', name: 'Ada' }, focus: 'title' },
      ]);
    }
  });

  it('omits a null cursor', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    a.awareness.setLocalState({ focus: 'title', cursor: null });

    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title' },
    ]);
  });

  it('ignores awareness for a client id another connection claimed', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const c = connect(rooms, { id: 'user-c', name: 'Cy' });
    b.awareness.setLocalState({ focus: 'title' });

    a.send(
      awarenessFrame([{ clientID: b.doc.clientID, clock: 99, state: null }])
    );

    expect(remoteStates(c.awareness)).toEqual([
      { user: { id: 'user-b', name: 'Bea' }, focus: 'title' },
    ]);
  });

  it('lets one connection claim at most four client ids', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    for (const clientID of [1, 2, 3, 4, 5]) {
      a.send(awarenessFrame([{ clientID, clock: 1, state: { focus: null } }]));
    }

    expect(remoteStates(b.awareness)).toHaveLength(
      CollabLimits.clientIdsPerConnection
    );
  });

  it('relays one record per client id however often a frame repeats it', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    b.socket.received = [];

    a.send(
      awarenessFrame([
        { clientID: 7, clock: 1, state: { focus: 'one' } },
        { clientID: 7, clock: 2, state: { focus: 'two' } },
        { clientID: 7, clock: 3, state: { focus: 'three' } },
      ])
    );

    expect(b.socket.received).toHaveLength(1);
    const decoder = decoding.createDecoder(b.socket.received[0]);
    decoding.readVarUint(decoder);
    const update = decoding.createDecoder(decoding.readVarUint8Array(decoder));
    expect(decoding.readVarUint(update)).toBe(1);
    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'three' },
    ]);
  });

  it('ignores an awareness frame with more records than a connection may own', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    a.send(
      awarenessFrame(
        Array.from({ length: CollabLimits.clientIdsPerConnection + 1 }, () => ({
          clientID: 7,
          clock: 1,
          state: { focus: 'title' },
        }))
      )
    );

    expect(remoteStates(b.awareness)).toEqual([]);
  });

  it('ignores an awareness state larger than the state limit', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    a.send(
      awarenessFrame([
        {
          clientID: 7,
          clock: 1,
          state: {
            focus: 'title',
            pad: 'x'.repeat(CollabLimits.awarenessStateBytes),
          },
        },
      ])
    );

    expect(remoteStates(b.awareness)).toEqual([]);
  });

  it('answers an awareness query with every state', () => {
    const a = connect(rooms);
    a.awareness.setLocalState({ focus: 'title' });
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    b.awareness.setLocalState(null);
    b.socket.received = [];

    b.send(
      frame(encoder =>
        encoding.writeVarUint(encoder, MessageType.QueryAwareness)
      )
    );

    expect(b.socket.received).toHaveLength(1);
    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title' },
    ]);
  });

  it('sends existing presence on join', () => {
    const a = connect(rooms);
    a.awareness.setLocalState({ focus: 'title' });

    const b = connect(rooms, { id: 'user-b', name: 'Bea' });

    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title' },
    ]);
  });

  it('removes presence on leave and destroys the empty room', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    a.awareness.setLocalState({ focus: 'title' });
    a.doc.getMap('draft').set('title', '"x"');

    rooms.leave(a.conn);

    expect(remoteStates(b.awareness)).toEqual([]);
    expect(rooms.size).toBe(1);

    rooms.leave(b.conn);
    expect(rooms.size).toBe(0);

    const c = connect(rooms, { id: 'user-c', name: 'Cy' });
    expect(c.doc.getMap('draft').get('title')).toBeUndefined();
  });

  it('relays presence again when a client returns with the same clock', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const presence = awarenessFrame([
      { clientID: 7, clock: 1, state: { focus: 'title' } },
    ]);
    a.send(presence);
    rooms.leave(a.conn);
    expect(remoteStates(b.awareness)).toEqual([]);

    const returned = connect(rooms);
    returned.send(presence);

    expect(remoteStates(b.awareness)).toEqual([
      { user: { id: 'user-a', name: 'Ada' }, focus: 'title' },
    ]);
  });

  it('ignores a second leave', () => {
    const a = connect(rooms);
    rooms.leave(a.conn);

    expect(() => rooms.leave(a.conn)).not.toThrow();
  });

  it('closes a connection sending too many frames with 4429', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const a = connect(rooms);
    const query = frame(encoder =>
      encoding.writeVarUint(encoder, MessageType.QueryAwareness)
    );

    for (let i = 0; i < CollabLimits.framesPerSecond; i++) {
      rooms.receive(a.conn, query);
    }
    expect(a.socket.closed).toBe(CloseCode.TooMany);
  });

  it('allows the frame budget again a second later', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const a = connect(rooms);
    const query = frame(encoder =>
      encoding.writeVarUint(encoder, MessageType.QueryAwareness)
    );

    for (let i = 0; i < CollabLimits.framesPerSecond - 5; i++) {
      rooms.receive(a.conn, query);
    }
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < CollabLimits.framesPerSecond - 5; i++) {
      rooms.receive(a.conn, query);
    }

    expect(a.socket.closed).toBeUndefined();
  });

  it('closes the sender with 4413 once the document grows too large', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const chunk = 'x'.repeat(900_000);

    for (let i = 0; i < 5 && a.socket.closed === undefined; i++) {
      a.doc.getMap('draft').set(`field${i}`, chunk);
    }

    expect(a.socket.closed).toBe(CloseCode.TooLarge);
    expect(b.doc.getMap('draft').size).toBeLessThan(5);
    expect(b.socket.closed).toBeUndefined();
  });

  it('counts updates Yjs has to hold back toward the document limit', () => {
    const a = connect(rooms);

    for (let i = 0; i < 8 && a.socket.closed === undefined; i++) {
      rooms.receive(
        a.conn,
        syncUpdate(detached(1000 + i, CollabLimits.documentBytes / 4))
      );
    }

    expect(a.socket.closed).toBe(CloseCode.TooLarge);
  });

  const fill = (tenant: string, i: number) => {
    const peer = connect(
      rooms,
      { id: `user-${tenant}-${i}`, name: 'Uma' },
      `tag:${i}`,
      undefined,
      tenant
    );
    peer.doc
      .getMap('draft')
      .set('body', 'x'.repeat(CollabLimits.documentBytes / 2));
    return peer;
  };

  it('asks a tenant to come back later once its documents together reach its budget', () => {
    const peers = [];

    for (let i = 0; i < 50; i++) {
      peers.push(fill('test', i));

      if (peers.at(-1)?.socket.closed !== undefined) {
        break;
      }
    }

    expect(peers.at(-1)?.socket.closed).toBe(CloseCode.TryAgainLater);
    expect(
      ((peers.length - 1) * CollabLimits.documentBytes) / 2
    ).toBeLessThanOrEqual(CollabLimits.tenantDocumentBytes);
    expect(fill('other', 0).socket.closed).toBeUndefined();
  });

  it('asks everyone to come back later once all documents together reach the server budget, until a room closes', () => {
    const peers = [];

    for (let i = 0; i < 200; i++) {
      peers.push(fill(`tenant-${i}`, i));

      if (peers.at(-1)?.socket.closed !== undefined) {
        break;
      }
    }

    expect(peers.at(-1)?.socket.closed).toBe(CloseCode.TryAgainLater);
    expect(
      ((peers.length - 1) * CollabLimits.documentBytes) / 2
    ).toBeLessThanOrEqual(CollabLimits.totalDocumentBytes);

    rooms.leave(peers[0].conn);

    expect(fill('fresh', 0).socket.closed).toBeUndefined();
  });

  it('does not re-encode the whole document for every update', () => {
    const a = connect(rooms);
    vi.mocked(Y.encodeStateAsUpdate).mockClear();

    for (let i = 0; i < 20; i++) {
      a.doc.getMap('draft').set(`field${i}`, '"x"');
    }

    expect(a.socket.closed).toBeUndefined();
    expect(Y.encodeStateAsUpdate).not.toHaveBeenCalled();
  });

  it('closes a connection asking for the full state again within a second', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const a = connect(rooms);
    const step1 = frame(encoder => {
      encoding.writeVarUint(encoder, MessageType.Sync);
      syncProtocol.writeSyncStep1(encoder, new Y.Doc());
    });

    vi.advanceTimersByTime(1000);
    rooms.receive(a.conn, step1);
    expect(a.socket.closed).toBeUndefined();

    rooms.receive(a.conn, step1);
    expect(a.socket.closed).toBe(CloseCode.TooMany);
  });

  it('closes malformed frames with 4400', () => {
    const a = connect(rooms);

    rooms.receive(a.conn, new Uint8Array([0, 2, 200, 1, 2]));

    expect(a.socket.closed).toBe(CloseCode.BadRequest);
  });

  it('hands a ticket frame to the renewal of its connection, within the frame budget', () => {
    const a = connect(rooms);
    const renew = vi.fn();
    a.conn.renew = renew;
    const ticket = frame(encoder => {
      encoding.writeVarUint(encoder, COLLAB_TICKET_MESSAGE);
      encoding.writeVarString(encoder, 'next-ticket');
    });

    rooms.receive(a.conn, ticket);
    expect(renew).toHaveBeenCalledWith('next-ticket');

    for (let i = 0; i < CollabLimits.framesPerSecond; i++) {
      rooms.receive(a.conn, ticket);
    }
    expect(a.socket.closed).toBe(CloseCode.TooMany);
  });

  it('closes unknown message types with 4400', () => {
    const a = connect(rooms);

    rooms.receive(a.conn, new Uint8Array([7]));

    expect(a.socket.closed).toBe(CloseCode.BadRequest);
  });

  it('refuses more connections per room than allowed', () => {
    for (let i = 0; i < CollabLimits.connectionsPerRoom; i++) {
      expect(
        connect(rooms, { id: `user-${i}`, name: `U${i}` }).code
      ).toBeUndefined();
    }

    expect(connect(rooms, { id: 'late', name: 'Late' }).code).toBe(
      CloseCode.TooMany
    );
    expect(
      connect(rooms, { id: 'late', name: 'Late' }, 'tag:other').code
    ).toBeUndefined();
  });

  it('refuses more sockets per user than allowed and frees them on leave', () => {
    const conns = Array.from(
      { length: CollabLimits.connectionsPerUser },
      (_, i) => connect(rooms, undefined, `tag:${i}`)
    );
    expect(conns.every(({ code }) => code === undefined)).toBe(true);

    expect(connect(rooms, undefined, 'tag:extra').code).toBe(CloseCode.TooMany);

    rooms.leave(conns[0].conn);
    expect(connect(rooms, undefined, 'tag:extra').code).toBeUndefined();
  });

  it('counts sockets per user separately in every tenant', () => {
    for (let i = 0; i < CollabLimits.connectionsPerUser; i++) {
      expect(connect(rooms, undefined, `tag:${i}`).code).toBeUndefined();
    }

    expect(
      connect(rooms, undefined, 'tag:abc', undefined, 'other').code
    ).toBeUndefined();
  });

  it('asks for more rooms per tenant than allowed to come back later and frees them on leave', () => {
    const conns = Array.from({ length: CollabLimits.roomsPerTenant }, (_, i) =>
      connect(rooms, { id: `user-${i}`, name: `U${i}` }, `tag:${i}`)
    );
    expect(conns.every(({ code }) => code === undefined)).toBe(true);

    expect(connect(rooms, { id: 'x', name: 'X' }, 'tag:extra').code).toBe(
      CloseCode.TryAgainLater
    );
    expect(rooms.size).toBe(CollabLimits.roomsPerTenant);
    expect(
      connect(rooms, { id: 'y', name: 'Y' }, 'tag:0').code
    ).toBeUndefined();
    expect(
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra', undefined, 'other')
        .code
    ).toBeUndefined();

    rooms.leave(conns[1].conn);
    expect(
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra').code
    ).toBeUndefined();
  });

  it('asks for more connections per tenant than allowed to come back later and frees them on leave', () => {
    const perRoom = CollabLimits.connectionsPerRoom;
    const conns = Array.from(
      { length: CollabLimits.connectionsPerTenant },
      (_, i) =>
        connect(
          rooms,
          { id: `user-${i}`, name: `U${i}` },
          `tag:${Math.floor(i / perRoom)}`
        )
    );
    expect(conns.every(({ code }) => code === undefined)).toBe(true);

    expect(connect(rooms, { id: 'x', name: 'X' }, 'tag:extra').code).toBe(
      CloseCode.TryAgainLater
    );
    expect(
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra', undefined, 'other')
        .code
    ).toBeUndefined();

    rooms.leave(conns[0].conn);
    expect(
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra').code
    ).toBeUndefined();
  });
});
