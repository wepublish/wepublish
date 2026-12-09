import type { Awareness } from 'y-protocols/awareness';

export type Peer = {
  readonly clientId: number;
  readonly id: string;
  readonly name: string;
  readonly image: string | null;
  readonly focus: string | null;
  readonly cursor: unknown;
};

export type PresenceStore = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly peers: () => readonly Peer[];
  readonly destroy: () => void;
};

type User = { id: string; name: string; image?: unknown };

const isUser = (value: unknown): value is User =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  'name' in value &&
  typeof value.id === 'string' &&
  typeof value.name === 'string';

function peersOf(awareness: Awareness): Peer[] {
  const peers: Peer[] = [];

  awareness.getStates().forEach((state, clientId) => {
    const user: unknown = state['user'];
    const focus: unknown = state['focus'];

    if (clientId !== awareness.clientID && isUser(user)) {
      peers.push({
        clientId,
        id: user.id,
        name: user.name,
        image: typeof user.image === 'string' ? user.image : null,
        focus: typeof focus === 'string' ? focus : null,
        cursor: state['cursor'],
      });
    }
  });

  return peers;
}

export function uniquePeers(peers: readonly Peer[]): Peer[] {
  const byUser = new Map<string, Peer>();

  for (const peer of peers) {
    if (!byUser.has(peer.id)) {
      byUser.set(peer.id, peer);
    }
  }

  return [...byUser.values()];
}

export function createPresenceStore(awareness: Awareness): PresenceStore {
  const listeners = new Set<() => void>();
  let snapshot: readonly Peer[] = peersOf(awareness);

  const onChange = () => {
    snapshot = peersOf(awareness);
    listeners.forEach(listener => listener());
  };

  awareness.on('change', onChange);

  return {
    subscribe: listener => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    peers: () => snapshot,
    destroy: () => awareness.off('change', onChange),
  };
}
