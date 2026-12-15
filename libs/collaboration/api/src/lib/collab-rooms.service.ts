import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import {
  COLLAB_FRAME_BYTES,
  COLLAB_TICKET_MESSAGE,
  CollabFromServer,
  CollabToServer,
} from '@wepublish/permissions';
import { CollabIdentity } from './collab-auth.service';
import { CloseCode } from './close-codes';
import { adjust, count } from './counts';

export const CollabLimits = {
  roomsPerTenant: 100,
  connectionsPerTenant: 250,
  connectionsPerRoom: 50,
  connectionsPerUser: 10,
  framesPerSecond: 100,
  bytesPerSecond: 2 * 1024 * 1024,
  bufferedBytes: 2 * COLLAB_FRAME_BYTES,
} as const;

export type CollabSocket = {
  readonly bufferedAmount: number;
  send(data: Uint8Array): void;
  close(code: number): void;
};

export type CollabConnection = {
  socket: CollabSocket;
  tenant: string;
  room: string;
  identity: CollabIdentity;
  renew?: (ticket: string) => void;
};

type Peer = {
  id: number;
  windowStart: number;
  frames: number;
  bytes: number;
  closed: boolean;
};

type Room = {
  peers: Map<CollabConnection, Peer>;
};

const frame = (type: number, write: (encoder: encoding.Encoder) => void) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, type);
  write(encoder);
  return encoding.toUint8Array(encoder);
};

const writePeer = (
  encoder: encoding.Encoder,
  id: number,
  { id: userId, name, image }: CollabIdentity
) => {
  encoding.writeVarUint(encoder, id);
  encoding.writeVarString(
    encoder,
    JSON.stringify(image ? { id: userId, name, image } : { id: userId, name })
  );
};

const roomKey = (conn: CollabConnection) => `${conn.tenant}/${conn.room}`;

@Injectable()
export class CollabRooms implements OnApplicationShutdown {
  private readonly rooms = new Map<string, Room>();
  private readonly userConnections = new Map<string, number>();
  private readonly tenantRooms = new Map<string, number>();
  private readonly tenantConnections = new Map<string, number>();
  private nextPeer = 1;
  readonly tenantAdmissions = new Map<string, number>();
  readonly addressFailures = new Map<string, number>();
  addressFailuresSince = 0;
  unadmitted = 0;

  get size() {
    return this.rooms.size;
  }

  join(conn: CollabConnection): number | undefined {
    const user = `${conn.tenant}/${conn.identity.id}`;
    const userCount = this.userConnections.get(user) ?? 0;
    const key = roomKey(conn);

    if (userCount >= CollabLimits.connectionsPerUser) {
      return CloseCode.TooMany;
    }

    if (
      count(this.tenantConnections, conn.tenant) >=
        CollabLimits.connectionsPerTenant ||
      (!this.rooms.has(key) &&
        count(this.tenantRooms, conn.tenant) >= CollabLimits.roomsPerTenant)
    ) {
      return CloseCode.TryAgainLater;
    }

    let room = this.rooms.get(key);

    if (room && room.peers.size >= CollabLimits.connectionsPerRoom) {
      return CloseCode.TooMany;
    }

    if (!room) {
      room = { peers: new Map() };
      this.rooms.set(key, room);
      adjust(this.tenantRooms, conn.tenant, 1);
    }

    const peers = room.peers;
    const id = this.nextPeer++;

    conn.socket.send(
      frame(CollabFromServer.Welcome, encoder => {
        encoding.writeVarUint(encoder, peers.size);
        peers.forEach((peer, other) =>
          writePeer(encoder, peer.id, other.identity)
        );
      })
    );
    this.relay(
      room,
      conn,
      frame(CollabFromServer.Joined, encoder =>
        writePeer(encoder, id, conn.identity)
      )
    );

    peers.set(conn, {
      id,
      windowStart: Date.now(),
      frames: 0,
      bytes: 0,
      closed: false,
    });
    this.userConnections.set(user, userCount + 1);
    adjust(this.tenantConnections, conn.tenant, 1);

    return undefined;
  }

  receive(conn: CollabConnection, data: Uint8Array) {
    const room = this.rooms.get(roomKey(conn));
    const peer = room?.peers.get(conn);

    if (!room || !peer || peer.closed) {
      return;
    }

    const now = Date.now();

    if (now - peer.windowStart >= 1000) {
      peer.windowStart = now;
      peer.frames = 0;
      peer.bytes = 0;
    }

    if (++peer.frames > CollabLimits.framesPerSecond) {
      return this.close(conn, peer, CloseCode.TooMany);
    }

    peer.bytes += data.byteLength;

    if (peer.bytes > CollabLimits.bytesPerSecond) {
      return this.close(conn, peer, CloseCode.TryAgainLater);
    }

    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);

      switch (type) {
        case CollabToServer.Broadcast:
          return this.relay(
            room,
            conn,
            this.message(peer, decoding.readVarUint8Array(decoder))
          );
        case CollabToServer.Direct:
          return this.direct(
            room,
            conn,
            decoding.readVarUint(decoder),
            this.message(peer, decoding.readVarUint8Array(decoder))
          );
        case COLLAB_TICKET_MESSAGE:
          return conn.renew?.(decoding.readVarString(decoder));
        default:
          return this.close(conn, peer, CloseCode.BadRequest);
      }
    } catch {
      return this.close(conn, peer, CloseCode.BadRequest);
    }
  }

  leave(conn: CollabConnection) {
    const key = roomKey(conn);
    const room = this.rooms.get(key);
    const peer = room?.peers.get(conn);

    if (!room || !peer) {
      return;
    }

    room.peers.delete(conn);
    adjust(this.userConnections, `${conn.tenant}/${conn.identity.id}`, -1);
    adjust(this.tenantConnections, conn.tenant, -1);

    if (room.peers.size === 0) {
      this.rooms.delete(key);
      adjust(this.tenantRooms, conn.tenant, -1);
      return;
    }

    this.relay(
      room,
      conn,
      frame(CollabFromServer.Left, encoder =>
        encoding.writeVarUint(encoder, peer.id)
      )
    );
  }

  onApplicationShutdown() {
    this.rooms.clear();
    this.userConnections.clear();
    this.tenantRooms.clear();
    this.tenantConnections.clear();
  }

  private message(from: Peer, payload: Uint8Array) {
    return frame(CollabFromServer.Message, encoder => {
      encoding.writeVarUint(encoder, from.id);
      encoding.writeVarUint8Array(encoder, payload);
    });
  }

  private relay(room: Room, from: CollabConnection, data: Uint8Array) {
    room.peers.forEach((peer, conn) => {
      if (conn !== from) {
        this.send(conn, peer, data);
      }
    });
  }

  private direct(
    room: Room,
    from: CollabConnection,
    target: number,
    data: Uint8Array
  ) {
    room.peers.forEach((peer, conn) => {
      if (peer.id === target && conn !== from) {
        this.send(conn, peer, data);
      }
    });
  }

  private send(conn: CollabConnection, peer: Peer, data: Uint8Array) {
    if (peer.closed) {
      return;
    }

    if (conn.socket.bufferedAmount > CollabLimits.bufferedBytes) {
      return this.close(conn, peer, CloseCode.TryAgainLater);
    }

    conn.socket.send(data);
  }

  private close(conn: CollabConnection, peer: Peer, code: number) {
    peer.closed = true;
    conn.socket.close(code);
  }
}
