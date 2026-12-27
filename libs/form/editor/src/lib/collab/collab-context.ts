import { createContext, useContext, useSyncExternalStore } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';
import type { ChangeSnapshot, ChangeStore, CollabUser } from './attribution';
import type { Peer, PresenceStore } from './presence-store';
import type { SharedKind } from './shared-leaves';

export type CollabConnection = {
  readonly awareness: Awareness;
  readonly synced: Promise<void>;
  readonly self: () => CollabUser | undefined;
  readonly destroy: () => void;
};

export type LeafHandle = {
  readonly caret?: () => number | undefined;
  readonly composing?: () => boolean;
  readonly editor?: true;
};

export type LeafRegistry = Map<string, LeafHandle>;

export type SharedType = Y.Text | Y.XmlFragment;

export type CollabTransport = (
  room: string,
  doc: Y.Doc,
  onUnavailable: () => void
) => CollabConnection | null;

export type CollabState = {
  readonly doc: Y.Doc;
  readonly shared: Y.Map<SharedType>;
  readonly registry: LeafRegistry;
  readonly awareness: Awareness;
  readonly presence: PresenceStore;
  readonly changes: ChangeStore;
  readonly self: () => CollabUser | undefined;
  readonly unavailable: boolean;
  readonly kinds: ReadonlyMap<string, SharedKind>;
};

export const CollabTransportContext = createContext<CollabTransport | null>(
  null
);

export const CollabContext = createContext<CollabState | null>(null);

const NO_PEERS: readonly Peer[] = [];

const noLeaf = () => null;

const noSubscription = () => () => undefined;

const noPeers = () => NO_PEERS;

const NO_CHANGES: ChangeSnapshot = { changedBy: new Map(), names: new Map() };

const noChanges = () => NO_CHANGES;

export function useChanges(): ChangeSnapshot & { readonly self?: string } {
  const collab = useContext(CollabContext);
  const changes = collab === null ? null : collab.changes;
  const snapshot = useSyncExternalStore(
    changes === null ? noSubscription : changes.subscribe,
    changes === null ? noChanges : changes.snapshot,
    noChanges
  );

  return { ...snapshot, self: collab?.self()?.id };
}

export function usePeers(): readonly Peer[] {
  const collab = useContext(CollabContext);
  const presence = collab === null ? null : collab.presence;

  return useSyncExternalStore(
    presence === null ? noSubscription : presence.subscribe,
    presence === null ? noPeers : presence.peers,
    noPeers
  );
}

const ofKind = (type: SharedType | undefined, kind: SharedKind | undefined) =>
  (
    (kind === 'text' && type instanceof Y.Text) ||
    (kind === 'richText' && type instanceof Y.XmlFragment)
  ) ?
    type
  : null;

export function useSharedLeaf(path: string): SharedType | null {
  const collab = useContext(CollabContext);
  const shared = collab === null ? null : collab.shared;
  const kind = collab === null ? undefined : collab.kinds.get(path);

  return useSyncExternalStore(
    shared === null ? noSubscription : (
      listener => {
        shared.observe(listener);

        return () => shared.unobserve(listener);
      }
    ),
    shared === null ? noLeaf : () => ofKind(shared.get(path), kind),
    noLeaf
  );
}
