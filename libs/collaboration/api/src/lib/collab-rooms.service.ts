import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { COLLAB_TICKET_MESSAGE } from '@wepublish/permissions';
import { CollabIdentity } from './collab-auth.service';
import { CloseCode } from './close-codes';
import { sanitizeCursor } from './collab-cursor';
import { adjust, count } from './counts';

export const MessageType = {
  Sync: 0,
  Awareness: 1,
  QueryAwareness: 3,
} as const;

export const CollabLimits = {
  roomsPerTenant: 100,
  connectionsPerTenant: 250,
  connectionsPerRoom: 50,
  connectionsPerUser: 10,
  clientIdsPerConnection: 4,
  framesPerSecond: 100,
  documentBytes: 256 * 1024,
  tenantDocumentBytes: 1024 * 1024,
  totalDocumentBytes: 2 * 1024 * 1024,
  focusLength: 200,
  awarenessStateBytes: 4 * 1024,
} as const;

export type CollabSocket = {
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
  clientIds: Set<number>;
  windowStart: number;
  frames: number;
  closed: boolean;
  stateSentAt: number;
};

type Room = {
  tenant: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  peers: Map<CollabConnection, Peer>;
  owners: Map<number, CollabConnection>;
  bytes: number;
  pending: number;
  measuredAt: number;
};

const frame = (type: number, write: (encoder: encoding.Encoder) => void) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, type);
  write(encoder);
  return encoding.toUint8Array(encoder);
};

const roomKey = (conn: CollabConnection) => `${conn.tenant}/${conn.room}`;

const pendingBytes = ({ store }: Y.Doc) =>
  (store.pendingStructs?.update.byteLength ?? 0) +
  (store.pendingDs?.byteLength ?? 0);

@Injectable()
export class CollabRooms implements OnApplicationShutdown {
  private readonly rooms = new Map<string, Room>();
  private readonly userConnections = new Map<string, number>();
  private readonly tenantRooms = new Map<string, number>();
  private readonly tenantConnections = new Map<string, number>();
  private readonly tenantBytes = new Map<string, number>();
  private totalBytes = 0;
  private measuredAt = -Infinity;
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

    const room = this.rooms.get(key) ?? this.createRoom(conn.tenant, key);

    if (room.peers.size >= CollabLimits.connectionsPerRoom) {
      return CloseCode.TooMany;
    }

    room.peers.set(conn, {
      clientIds: new Set(),
      windowStart: Date.now(),
      frames: 0,
      closed: false,
      stateSentAt: -Infinity,
    });
    this.userConnections.set(user, userCount + 1);
    adjust(this.tenantConnections, conn.tenant, 1);

    conn.socket.send(
      frame(MessageType.Sync, encoder =>
        syncProtocol.writeSyncStep1(encoder, room.doc)
      )
    );

    if (room.awareness.getStates().size > 0) {
      conn.socket.send(this.awarenessFrame(room));
    }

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
    }

    if (++peer.frames > CollabLimits.framesPerSecond) {
      return this.close(conn, peer, CloseCode.TooMany);
    }

    try {
      const decoder = decoding.createDecoder(data);
      const type = decoding.readVarUint(decoder);

      switch (type) {
        case MessageType.Sync:
          return this.receiveSync(room, conn, peer, decoder);
        case MessageType.Awareness:
          return this.receiveAwareness(room, conn, peer, decoder);
        case MessageType.QueryAwareness:
          return conn.socket.send(this.awarenessFrame(room));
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

    for (const clientId of peer.clientIds) {
      room.owners.delete(clientId);
    }

    if (room.peers.size === 0) {
      this.grow(room, -room.bytes);
      room.doc.destroy();
      this.rooms.delete(key);
      adjust(this.tenantRooms, conn.tenant, -1);
      return;
    }

    awarenessProtocol.removeAwarenessStates(
      room.awareness,
      [...peer.clientIds],
      conn
    );
  }

  onApplicationShutdown() {
    for (const room of this.rooms.values()) {
      room.doc.destroy();
    }

    this.rooms.clear();
    this.userConnections.clear();
    this.tenantRooms.clear();
    this.tenantConnections.clear();
    this.tenantBytes.clear();
    this.totalBytes = 0;
  }

  private createRoom(tenant: string, key: string) {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null);

    const room: Room = {
      tenant,
      doc,
      awareness,
      peers: new Map(),
      owners: new Map(),
      bytes: 0,
      pending: 0,
      measuredAt: -Infinity,
    };

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      this.grow(room, update.byteLength);
      const data = frame(MessageType.Sync, encoder =>
        syncProtocol.writeUpdate(encoder, update)
      );

      for (const conn of room.peers.keys()) {
        if (conn !== origin) {
          conn.socket.send(data);
        }
      }
    });

    awareness.on(
      'update',
      ({ added, updated, removed }: Record<string, number[]>) => {
        const data = frame(MessageType.Awareness, encoder =>
          encoding.writeVarUint8Array(
            encoder,
            awarenessProtocol.encodeAwarenessUpdate(awareness, [
              ...added,
              ...updated,
              ...removed,
            ])
          )
        );

        for (const conn of room.peers.keys()) {
          conn.socket.send(data);
        }
      }
    );

    this.rooms.set(key, room);
    adjust(this.tenantRooms, tenant, 1);

    return room;
  }

  private receiveSync(
    room: Room,
    conn: CollabConnection,
    peer: Peer,
    decoder: decoding.Decoder
  ) {
    const syncType = decoding.readVarUint(decoder);

    if (syncType === syncProtocol.messageYjsSyncStep1) {
      const now = Date.now();

      if (now - peer.stateSentAt < 1000) {
        return this.close(conn, peer, CloseCode.TooMany);
      }

      peer.stateSentAt = now;
      const stateVector = decoding.readVarUint8Array(decoder);

      return conn.socket.send(
        frame(MessageType.Sync, encoder =>
          syncProtocol.writeSyncStep2(encoder, room.doc, stateVector)
        )
      );
    }

    if (
      syncType !== syncProtocol.messageYjsSyncStep2 &&
      syncType !== syncProtocol.messageYjsUpdate
    ) {
      return this.close(conn, peer, CloseCode.BadRequest);
    }

    const update = decoding.readVarUint8Array(decoder);

    const code = this.refusal(room, update.byteLength);

    if (code !== undefined) {
      return this.close(conn, peer, code);
    }

    Y.applyUpdate(room.doc, update, conn);
    const pending = pendingBytes(room.doc);
    this.grow(room, pending - room.pending);
    room.pending = pending;
  }

  private refusal(room: Room, incoming: number) {
    const now = Date.now();

    if (room.bytes + incoming > CollabLimits.documentBytes) {
      if (now - room.measuredAt >= 1000) {
        this.measure(room, now);
      }

      if (room.bytes + incoming > CollabLimits.documentBytes) {
        return CloseCode.TooLarge;
      }
    }

    if (!this.withinBudget(room.tenant, incoming)) {
      if (now - this.measuredAt >= 1000) {
        this.measuredAt = now;
        this.rooms.forEach(each => this.measure(each, now));
      }

      if (!this.withinBudget(room.tenant, incoming)) {
        return CloseCode.TryAgainLater;
      }
    }

    return undefined;
  }

  private withinBudget(tenant: string, incoming: number) {
    return (
      count(this.tenantBytes, tenant) + incoming <=
        CollabLimits.tenantDocumentBytes &&
      this.totalBytes + incoming <= CollabLimits.totalDocumentBytes
    );
  }

  private measure(room: Room, now: number) {
    room.measuredAt = now;
    room.pending = pendingBytes(room.doc);
    this.grow(room, Y.encodeStateAsUpdate(room.doc).byteLength - room.bytes);
  }

  private grow(room: Room, by: number) {
    room.bytes += by;
    adjust(this.tenantBytes, room.tenant, by);
    this.totalBytes += by;
  }

  private receiveAwareness(
    room: Room,
    conn: CollabConnection,
    peer: Peer,
    decoder: decoding.Decoder
  ) {
    const update = decoding.createDecoder(decoding.readVarUint8Array(decoder));
    const count = decoding.readVarUint(update);
    const entries = new Map<
      number,
      { clientId: number; clock: number; state: unknown }
    >();

    if (count > CollabLimits.clientIdsPerConnection) {
      return;
    }

    for (let i = 0; i < count; i++) {
      const clientId = decoding.readVarUint(update);
      const clock = decoding.readVarUint(update);
      const raw = decoding.readVarString(update);

      if (raw.length > CollabLimits.awarenessStateBytes) {
        continue;
      }

      const state = JSON.parse(raw);
      const owner = room.owners.get(clientId);
      const known = room.awareness.meta.get(clientId);

      if (owner && owner !== conn) {
        continue;
      }

      if (!owner) {
        if (peer.clientIds.size >= CollabLimits.clientIdsPerConnection) {
          continue;
        }

        peer.clientIds.add(clientId);
        room.owners.set(clientId, conn);
      }

      const focus = state?.focus;
      const cursor = sanitizeCursor(state?.cursor);

      entries.set(clientId, {
        clientId,
        clock:
          (
            state !== null &&
            known &&
            !room.awareness.states.has(clientId) &&
            clock <= known.clock
          ) ?
            known.clock + 1
          : clock,
        state:
          state === null ? null : (
            {
              user: conn.identity,
              focus:
                (
                  typeof focus === 'string' &&
                  focus.length <= CollabLimits.focusLength
                ) ?
                  focus
                : null,
              ...(cursor === undefined ? {} : { cursor }),
            }
          ),
      });
    }

    if (entries.size === 0) {
      return;
    }

    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, entries.size);

    for (const { clientId, clock, state } of entries.values()) {
      encoding.writeVarUint(encoder, clientId);
      encoding.writeVarUint(encoder, clock);
      encoding.writeVarString(encoder, JSON.stringify(state));
    }

    awarenessProtocol.applyAwarenessUpdate(
      room.awareness,
      encoding.toUint8Array(encoder),
      conn
    );
  }

  private awarenessFrame(room: Room) {
    return frame(MessageType.Awareness, encoder =>
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, [
          ...room.awareness.getStates().keys(),
        ])
      )
    );
  }

  private close(conn: CollabConnection, peer: Peer, code: number) {
    peer.closed = true;
    conn.socket.close(code);
  }
}
