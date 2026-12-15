import { CollabFromServer, CollabToServer } from '@wepublish/permissions';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import {
  applyAwarenessUpdate,
  type Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import type * as Y from 'yjs';

import { sanitizeCursor } from './collab-cursor';
import type { RoomCipher } from './room-cipher';

export const AWARENESS_INTERVAL = 50;
export const SYNC_TIMEOUT = 3000;

const CLIENT_IDS_PER_PEER = 4;
const FOCUS_LENGTH = 200;
const NAME_LENGTH = 200;
const IMAGE_LENGTH = 2048;
const STATE_BYTES = 4 * 1024;

const Payload = { Sync: 0, Awareness: 1 } as const;

const RELAY = Symbol('relay');

type Identity = { id: string; name: string; image?: string };

type Peer = { identity: Identity; clientIds: Set<number> };

type AwarenessChanges = {
  added: number[];
  updated: number[];
  removed: number[];
};

export type RoomRelay = {
  readonly receive: (data: Uint8Array) => void;
  readonly disconnected: () => void;
  readonly destroy: () => void;
};

const encode = (type: number, write: (encoder: encoding.Encoder) => void) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, type);
  write(encoder);
  return encoding.toUint8Array(encoder);
};

const readIdentity = (decoder: decoding.Decoder): Identity | undefined => {
  const { id, name, image } = JSON.parse(decoding.readVarString(decoder));

  if (typeof id !== 'string' || !id || typeof name !== 'string') {
    return undefined;
  }

  const identity = { id, name: name.slice(0, NAME_LENGTH) };

  return (
      typeof image === 'string' &&
        image.length <= IMAGE_LENGTH &&
        /^https?:\/\//i.test(image)
    ) ?
      { ...identity, image }
    : identity;
};

export function createRoomRelay({
  doc,
  awareness,
  cipher,
  send,
  onSynced,
}: {
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly cipher: RoomCipher;
  readonly send: (data: Uint8Array<ArrayBuffer>) => void;
  readonly onSynced: () => void;
}): RoomRelay {
  const peers = new Map<number, Peer>();
  const owners = new Map<number, number>();
  let welcomed = false;
  let synced = false;
  let destroyed = false;
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  let awarenessTimer: ReturnType<typeof setTimeout> | undefined;
  let awarenessPending = false;
  let incoming = Promise.resolve();
  let outgoing = Promise.resolve();

  const post = (target: number | undefined, plain: Uint8Array) => {
    outgoing = outgoing
      .then(async () => {
        const sealed = await cipher.seal(plain);

        if (destroyed || !welcomed) {
          return;
        }

        send(
          target === undefined ?
            encode(CollabToServer.Broadcast, encoder =>
              encoding.writeVarUint8Array(encoder, sealed)
            )
          : encode(CollabToServer.Direct, encoder => {
              encoding.writeVarUint(encoder, target);
              encoding.writeVarUint8Array(encoder, sealed);
            })
        );
      })
      .catch(() => undefined);
  };

  const presence = () =>
    encode(Payload.Awareness, encoder =>
      encoding.writeVarUint8Array(
        encoder,
        encodeAwarenessUpdate(awareness, [awareness.clientID])
      )
    );

  const stateVector = () =>
    encode(Payload.Sync, encoder => syncProtocol.writeSyncStep1(encoder, doc));

  const greet = (target: number | undefined) => {
    post(target, stateVector());

    if (awareness.getLocalState() !== null) {
      post(target, presence());
    }
  };

  const synchronized = () => {
    clearTimeout(syncTimer);
    syncTimer = undefined;

    if (!synced) {
      synced = true;
      onSynced();
    }
  };

  const forget = (id: number) => {
    const peer = peers.get(id);

    if (!peer) {
      return;
    }

    peers.delete(id);
    peer.clientIds.forEach(clientId => owners.delete(clientId));
    removeAwarenessStates(awareness, [...peer.clientIds], RELAY);
  };

  const forgetAll = () => {
    welcomed = false;
    clearTimeout(syncTimer);
    syncTimer = undefined;
    [...peers.keys()].forEach(forget);
  };

  const receivePresence = (id: number, peer: Peer, update: Uint8Array) => {
    const decoder = decoding.createDecoder(update);
    const count = decoding.readVarUint(decoder);

    if (count > CLIENT_IDS_PER_PEER) {
      return;
    }

    const entries = new Map<
      number,
      { clientId: number; clock: number; state: unknown }
    >();

    for (let i = 0; i < count; i++) {
      const clientId = decoding.readVarUint(decoder);
      const clock = decoding.readVarUint(decoder);
      const raw = decoding.readVarString(decoder);

      if (raw.length > STATE_BYTES || clientId === awareness.clientID) {
        continue;
      }

      const state = JSON.parse(raw);
      const owner = owners.get(clientId);

      if (owner !== undefined && owner !== id) {
        continue;
      }

      if (owner === undefined) {
        if (peer.clientIds.size >= CLIENT_IDS_PER_PEER) {
          continue;
        }

        peer.clientIds.add(clientId);
        owners.set(clientId, id);
      }

      const known = awareness.meta.get(clientId);
      const focus = state?.focus;
      const cursor = sanitizeCursor(state?.cursor);

      entries.set(clientId, {
        clientId,
        clock:
          (
            state !== null &&
            known &&
            !awareness.states.has(clientId) &&
            clock <= known.clock
          ) ?
            known.clock + 1
          : clock,
        state:
          state === null ? null : (
            {
              user: peer.identity,
              focus:
                typeof focus === 'string' && focus.length <= FOCUS_LENGTH ?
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

    applyAwarenessUpdate(awareness, encoding.toUint8Array(encoder), RELAY);
  };

  const receiveMessage = async (id: number, sealed: Uint8Array) => {
    const peer = peers.get(id);
    const plain = peer && (await cipher.open(peer.identity.id, sealed));

    if (!peer || !plain || peers.get(id) !== peer) {
      return;
    }

    const decoder = decoding.createDecoder(plain);
    const kind = decoding.readVarUint(decoder);

    if (kind === Payload.Awareness) {
      return receivePresence(id, peer, decoding.readVarUint8Array(decoder));
    }

    if (kind !== Payload.Sync) {
      return;
    }

    const reply = encoding.createEncoder();
    encoding.writeVarUint(reply, Payload.Sync);
    const type = syncProtocol.readSyncMessage(decoder, reply, doc, RELAY);

    if (encoding.length(reply) > 1) {
      post(id, encoding.toUint8Array(reply));
    }

    if (type === syncProtocol.messageYjsSyncStep2) {
      synchronized();
    }
  };

  const receiveFrame = async (data: Uint8Array) => {
    const decoder = decoding.createDecoder(data);
    const type = decoding.readVarUint(decoder);

    switch (type) {
      case CollabFromServer.Welcome: {
        forgetAll();
        const count = decoding.readVarUint(decoder);

        for (let i = 0; i < count; i++) {
          const id = decoding.readVarUint(decoder);
          const identity = readIdentity(decoder);

          if (identity) {
            peers.set(id, { identity, clientIds: new Set() });
          }
        }

        welcomed = true;
        synced = false;

        if (peers.size === 0) {
          synchronized();
        } else {
          syncTimer = setTimeout(synchronized, SYNC_TIMEOUT);
        }

        return greet(undefined);
      }
      case CollabFromServer.Joined: {
        const id = decoding.readVarUint(decoder);
        const identity = readIdentity(decoder);

        if (!identity) {
          return;
        }

        peers.set(id, { identity, clientIds: new Set() });

        return greet(id);
      }
      case CollabFromServer.Left:
        forget(decoding.readVarUint(decoder));

        if (welcomed && peers.size === 0) {
          synchronized();
        }

        return;
      case CollabFromServer.Message:
        return receiveMessage(
          decoding.readVarUint(decoder),
          decoding.readVarUint8Array(decoder)
        );
    }
  };

  const onUpdate = (update: Uint8Array, origin: unknown) => {
    if (origin !== RELAY && welcomed) {
      post(
        undefined,
        encode(Payload.Sync, encoder =>
          syncProtocol.writeUpdate(encoder, update)
        )
      );
    }
  };

  const flushPresence = () => {
    if (awarenessPending) {
      awarenessPending = false;
      post(undefined, presence());
      awarenessTimer = setTimeout(flushPresence, AWARENESS_INTERVAL);
    } else {
      awarenessTimer = undefined;
    }
  };

  const onAwareness = ({ added, updated, removed }: AwarenessChanges) => {
    if (
      !welcomed ||
      ![...added, ...updated, ...removed].includes(awareness.clientID)
    ) {
      return;
    }

    if (awarenessTimer === undefined) {
      post(undefined, presence());
      awarenessTimer = setTimeout(flushPresence, AWARENESS_INTERVAL);
    } else {
      awarenessPending = true;
    }
  };

  if (awareness.meta.get(awareness.clientID)?.clock === 0) {
    awareness.setLocalState(awareness.getLocalState());
  }

  doc.on('update', onUpdate);
  awareness.on('update', onAwareness);

  return {
    receive: data => {
      incoming = incoming
        .then(() => (destroyed ? undefined : receiveFrame(data)))
        .catch(() => undefined);
    },
    disconnected: () => {
      incoming = incoming.then(forgetAll).catch(() => undefined);
    },
    destroy: () => {
      destroyed = true;
      clearTimeout(syncTimer);
      clearTimeout(awarenessTimer);
      doc.off('update', onUpdate);
      awareness.off('update', onAwareness);
    },
  };
}
