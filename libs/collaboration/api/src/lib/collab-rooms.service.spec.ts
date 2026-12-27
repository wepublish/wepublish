import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import {
  COLLAB_TICKET_MESSAGE,
  CollabFromServer,
  CollabToServer,
} from '@wepublish/permissions';
import { CloseCode } from './close-codes';
import {
  CollabConnection,
  CollabLimits,
  CollabRooms,
} from './collab-rooms.service';

class FakeSocket {
  closed?: number;
  bufferedAmount = 0;
  received: Uint8Array[] = [];

  send(data: Uint8Array) {
    this.received.push(data);
  }

  close(code: number) {
    this.closed ??= code;
  }
}

type Identity = { id: string; name: string; image?: string };

type Relayed =
  | { kind: 'welcome'; peers: { peer: number; identity: Identity }[] }
  | { kind: 'joined'; peer: number; identity: Identity }
  | { kind: 'left'; peer: number }
  | { kind: 'message'; peer: number; payload: number[] };

const frame = (write: (encoder: encoding.Encoder) => void) => {
  const encoder = encoding.createEncoder();
  write(encoder);
  return encoding.toUint8Array(encoder);
};

const broadcast = (payload: number[]) =>
  frame(encoder => {
    encoding.writeVarUint(encoder, CollabToServer.Broadcast);
    encoding.writeVarUint8Array(encoder, new Uint8Array(payload));
  });

const direct = (peer: number, payload: number[]) =>
  frame(encoder => {
    encoding.writeVarUint(encoder, CollabToServer.Direct);
    encoding.writeVarUint(encoder, peer);
    encoding.writeVarUint8Array(encoder, new Uint8Array(payload));
  });

const read = (data: Uint8Array): Relayed => {
  const decoder = decoding.createDecoder(data);
  const type = decoding.readVarUint(decoder);

  switch (type) {
    case CollabFromServer.Welcome: {
      const count = decoding.readVarUint(decoder);
      return {
        kind: 'welcome',
        peers: Array.from({ length: count }, () => ({
          peer: decoding.readVarUint(decoder),
          identity: JSON.parse(decoding.readVarString(decoder)),
        })),
      };
    }
    case CollabFromServer.Joined:
      return {
        kind: 'joined',
        peer: decoding.readVarUint(decoder),
        identity: JSON.parse(decoding.readVarString(decoder)),
      };
    case CollabFromServer.Left:
      return { kind: 'left', peer: decoding.readVarUint(decoder) };
    case CollabFromServer.Message:
      return {
        kind: 'message',
        peer: decoding.readVarUint(decoder),
        payload: [...decoding.readVarUint8Array(decoder)],
      };
    default:
      throw new Error(`unknown frame ${type}`);
  }
};

function connect(
  rooms: CollabRooms,
  identity: Identity = { id: 'user-a', name: 'Ada' },
  room = 'tag:abc',
  tenant = 'test'
) {
  const socket = new FakeSocket();
  const conn: CollabConnection = { socket, tenant, room, identity };
  const code = rooms.join(conn);
  const frames = () => socket.received.map(read);
  const take = () => socket.received.splice(0).map(read);
  const peer = () => {
    const welcome = frames()[0];
    return welcome?.kind === 'welcome' ? welcome.peers : [];
  };

  return { socket, conn, code, frames, take, peer };
}

describe('CollabRooms', () => {
  let rooms: CollabRooms;

  beforeEach(() => {
    rooms = new CollabRooms();
  });

  afterEach(() => {
    rooms.onApplicationShutdown();
    vi.useRealTimers();
  });

  it('welcomes a newcomer with who is in the room and tells the others who came', () => {
    const a = connect(rooms);
    expect(a.take()).toEqual([{ kind: 'welcome', peers: [] }]);

    const b = connect(rooms, {
      id: 'user-b',
      name: 'Bea',
      image: 'https://example.com/b.png',
    });

    const [welcome] = b.take();
    expect(welcome).toEqual({
      kind: 'welcome',
      peers: [
        { peer: expect.any(Number), identity: { id: 'user-a', name: 'Ada' } },
      ],
    });
    expect(a.take()).toEqual([
      {
        kind: 'joined',
        peer: expect.any(Number),
        identity: {
          id: 'user-b',
          name: 'Bea',
          image: 'https://example.com/b.png',
        },
      },
    ]);
  });

  it('relays a broadcast as it came to everyone else, named by the server', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const c = connect(rooms, { id: 'user-c', name: 'Cy' });
    const [{ peer: idA }] = b.peer();
    a.take();
    b.take();
    c.take();

    rooms.receive(a.conn, broadcast([1, 2, 3]));

    expect(a.take()).toEqual([]);
    expect(b.take()).toEqual([
      { kind: 'message', peer: idA, payload: [1, 2, 3] },
    ]);
    expect(c.take()).toEqual([
      { kind: 'message', peer: idA, payload: [1, 2, 3] },
    ]);
  });

  it('sends a direct frame only to the peer it names', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const c = connect(rooms, { id: 'user-c', name: 'Cy' });
    const [{ peer: idA }, { peer: idB }] = c.peer();
    a.take();
    b.take();
    c.take();

    rooms.receive(a.conn, direct(idB, [9]));

    expect(b.take()).toEqual([{ kind: 'message', peer: idA, payload: [9] }]);
    expect(c.take()).toEqual([]);
    expect(a.take()).toEqual([]);
  });

  it('drops a direct frame to a peer that is not in the room', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const elsewhere = connect(rooms, { id: 'user-c', name: 'Cy' }, 'tag:other');
    const [{ peer: idA }] = b.peer();
    b.take();

    rooms.receive(a.conn, direct(idA + 100, [9]));
    rooms.receive(a.conn, direct(idA, [9]));

    expect(a.socket.closed).toBeUndefined();
    expect(a.frames().filter(({ kind }) => kind === 'message')).toEqual([]);
    expect(b.take()).toEqual([]);
    expect(elsewhere.frames()).toEqual([{ kind: 'welcome', peers: [] }]);
  });

  it('keeps rooms and tenants apart', () => {
    const a = connect(rooms);
    const room = connect(rooms, { id: 'user-b', name: 'Bea' }, 'tag:other');
    const tenant = connect(
      rooms,
      { id: 'user-c', name: 'Cy' },
      'tag:abc',
      'other'
    );

    rooms.receive(a.conn, broadcast([1]));

    expect(room.frames()).toEqual([{ kind: 'welcome', peers: [] }]);
    expect(tenant.frames()).toEqual([{ kind: 'welcome', peers: [] }]);
  });

  it('tells the others who left and forgets an empty room', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const [{ peer: idA }] = b.peer();
    b.take();

    rooms.leave(a.conn);

    expect(b.take()).toEqual([{ kind: 'left', peer: idA }]);
    expect(rooms.size).toBe(1);

    rooms.leave(b.conn);
    expect(rooms.size).toBe(0);
  });

  it('never gives two connections of a room the same peer id', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const [{ peer: idA }] = b.peer();
    rooms.leave(a.conn);

    const again = connect(rooms);
    const joined = b.frames().find(({ kind }) => kind === 'joined');

    expect(again.peer().map(({ peer }) => peer)).not.toContain(idA);
    expect(joined?.kind === 'joined' && joined.peer).not.toBe(idA);
  });

  it('ignores a second leave', () => {
    const a = connect(rooms);
    rooms.leave(a.conn);

    expect(() => rooms.leave(a.conn)).not.toThrow();
  });

  it('closes a connection sending too many frames with 4429', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const a = connect(rooms);

    for (let i = 0; i < CollabLimits.framesPerSecond; i++) {
      rooms.receive(a.conn, broadcast([1]));
    }
    expect(a.socket.closed).toBeUndefined();

    rooms.receive(a.conn, broadcast([1]));
    expect(a.socket.closed).toBe(CloseCode.TooMany);
  });

  it('allows the frame budget again a second later', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const a = connect(rooms);

    for (let i = 0; i < CollabLimits.framesPerSecond; i++) {
      rooms.receive(a.conn, broadcast([1]));
    }
    vi.advanceTimersByTime(1000);
    for (let i = 0; i < CollabLimits.framesPerSecond; i++) {
      rooms.receive(a.conn, broadcast([1]));
    }

    expect(a.socket.closed).toBeUndefined();
  });

  it('asks a connection sending more bytes a second than it may to come back later', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    const chunk = new Array(CollabLimits.bytesPerSecond / 4 - 16).fill(7);
    b.take();

    for (let i = 0; i < 4; i++) {
      rooms.receive(a.conn, broadcast(chunk));
    }
    expect(a.socket.closed).toBeUndefined();

    rooms.receive(a.conn, broadcast(chunk));
    expect(a.socket.closed).toBe(CloseCode.TryAgainLater);
    expect(b.take()).toHaveLength(4);
  });

  it('drops a peer that falls behind instead of buffering for it, and keeps relaying to the rest', () => {
    const a = connect(rooms);
    const slow = connect(rooms, { id: 'user-b', name: 'Bea' });
    const c = connect(rooms, { id: 'user-c', name: 'Cy' });
    slow.take();
    c.take();
    slow.socket.bufferedAmount = CollabLimits.bufferedBytes + 1;

    rooms.receive(a.conn, broadcast([1]));

    expect(slow.socket.closed).toBe(CloseCode.TryAgainLater);
    expect(slow.take()).toEqual([]);
    expect(c.take()).toHaveLength(1);
    expect(a.socket.closed).toBeUndefined();
  });

  it('closes malformed frames with 4400', () => {
    const a = connect(rooms);

    rooms.receive(a.conn, new Uint8Array([CollabToServer.Broadcast, 5, 1]));

    expect(a.socket.closed).toBe(CloseCode.BadRequest);
  });

  it('closes unknown message types with 4400', () => {
    const a = connect(rooms);

    rooms.receive(a.conn, new Uint8Array([7]));

    expect(a.socket.closed).toBe(CloseCode.BadRequest);
  });

  it('relays nothing more from a connection it closed', () => {
    const a = connect(rooms);
    const b = connect(rooms, { id: 'user-b', name: 'Bea' });
    b.take();

    rooms.receive(a.conn, new Uint8Array([7]));
    rooms.receive(a.conn, broadcast([1]));

    expect(b.take()).toEqual([]);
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

    expect(connect(rooms, undefined, 'tag:abc', 'other').code).toBeUndefined();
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
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra', 'other').code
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
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra', 'other').code
    ).toBeUndefined();

    rooms.leave(conns[0].conn);
    expect(
      connect(rooms, { id: 'x', name: 'X' }, 'tag:extra').code
    ).toBeUndefined();
  });
});
