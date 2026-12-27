export type CollabConnectionState =
  'connected' | 'connecting' | 'failing' | 'notConfigured';

export type CollabConnectionCause = number | 'ticket' | 'timeout';

export type CollabConnection = {
  state: CollabConnectionState;
  cause?: CollabConnectionCause;
  lastSuccessAt?: Date;
};

const reports = new Map<object, CollabConnection>();
const listeners = new Set<() => void>();
let latest: CollabConnection | undefined;

export function reportCollabConnection(
  owner: object,
  report: CollabConnection | undefined
) {
  reports.delete(owner);

  if (report) {
    reports.set(owner, report);
  }

  latest = [...reports.values()].at(-1);
  listeners.forEach(listener => listener());
}

export const liveCollabConnection = () => latest;

export function subscribeCollabConnection(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}
