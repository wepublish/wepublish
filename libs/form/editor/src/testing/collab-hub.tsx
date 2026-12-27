import type { ReactNode } from 'react';
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import * as Y from 'yjs';

import {
  CollabTransportContext,
  type CollabTransport,
} from '../lib/collab/collab-context';
import { SHARED } from '../lib/collab/seed';

type HubUser = { readonly id: string; readonly name: string };

type Member = {
  readonly user: HubUser;
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly onUnavailable: () => void;
};

const HUB = Symbol('collab hub');

export type CollabHub = {
  readonly as: (user: HubUser) => (props: { children: ReactNode }) => ReactNode;
  readonly offline: () => void;
  readonly online: () => void;
  readonly close: () => void;
  readonly members: (room: string) => string[];
  readonly joined: (room: string) => string[];
  readonly draftKeys: (room: string) => string[];
  readonly sharedKeys: (room: string) => string[];
  readonly sharedText: (room: string, path: string) => string | undefined;
};

export function createCollabHub(): CollabHub {
  const rooms = new Map<string, Set<Member>>();
  const joins: { room: string; user: string }[] = [];
  const waiting: (() => void)[] = [];
  let connected = true;

  const others = (room: string, self: Member) =>
    [...(rooms.get(room) ?? [])].filter(member => member !== self);

  const exchange = (from: Member, to: Member) => {
    Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc), HUB);
    applyAwarenessUpdate(
      to.awareness,
      encodeAwarenessUpdate(from.awareness, [
        ...from.awareness.getStates().keys(),
      ]),
      HUB
    );
  };

  const transportFor =
    (user: HubUser): CollabTransport =>
    (room, doc, onUnavailable) => {
      const awareness = new Awareness(doc);
      const member: Member = { user, doc, awareness, onUnavailable };
      const members = rooms.get(room) ?? new Set<Member>();

      rooms.set(room, members.add(member));
      joins.push({ room, user: user.id });
      awareness.setLocalStateField('user', user);

      const onUpdate = (update: Uint8Array, origin: unknown) => {
        if (origin !== HUB && connected) {
          others(room, member).forEach(other =>
            Y.applyUpdate(other.doc, update, HUB)
          );
        }
      };
      const onAwareness = (
        changes: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown
      ) => {
        if (origin !== HUB && connected) {
          const update = encodeAwarenessUpdate(awareness, [
            ...changes.added,
            ...changes.updated,
            ...changes.removed,
          ]);

          others(room, member).forEach(other =>
            applyAwarenessUpdate(other.awareness, update, HUB)
          );
        }
      };

      doc.on('update', onUpdate);
      awareness.on('update', onAwareness);

      if (connected) {
        others(room, member).forEach(other => {
          exchange(other, member);
          exchange(member, other);
        });
      }

      const synced =
        connected ?
          Promise.resolve()
        : new Promise<void>(resolve => waiting.push(resolve));

      return {
        awareness,
        synced,
        self: () => user,
        destroy: () => {
          doc.off('update', onUpdate);
          awareness.off('update', onAwareness);
          members.delete(member);
          others(room, member).forEach(other =>
            removeAwarenessStates(other.awareness, [doc.clientID], HUB)
          );
          awareness.destroy();
        },
      };
    };

  return {
    as: user => {
      const transport = transportFor(user);

      return ({ children }) => (
        <CollabTransportContext.Provider value={transport}>
          {children}
        </CollabTransportContext.Provider>
      );
    },
    offline: () => {
      connected = false;
    },
    online: () => {
      connected = true;

      for (const members of rooms.values()) {
        for (const from of members) {
          for (const to of members) {
            if (from !== to) {
              exchange(from, to);
            }
          }
        }
      }

      waiting.splice(0).forEach(resolve => resolve());
    },
    close: () => {
      for (const members of rooms.values()) {
        members.forEach(member => member.onUnavailable());
      }
    },
    members: room => [...(rooms.get(room) ?? [])].map(member => member.user.id),
    joined: room =>
      joins.filter(join => join.room === room).map(({ user }) => user),
    draftKeys: room => {
      const [member] = rooms.get(room) ?? [];

      return member === undefined ?
          []
        : [...member.doc.getMap('draft').keys()].sort();
    },
    sharedKeys: room => {
      const [member] = rooms.get(room) ?? [];

      return member === undefined ?
          []
        : [...member.doc.getMap(SHARED).keys()].sort();
    },
    sharedText: (room, path) => {
      const [member] = rooms.get(room) ?? [];

      return member?.doc.getMap(SHARED).get(path)?.toString();
    },
  };
}
