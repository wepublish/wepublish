import * as Y from 'yjs';
import { SHARED } from './seed';

export const CHANGED_BY = 'changedBy';

export const CONTRIBUTORS = 'contributors';

export type CollabUser = { readonly id: string; readonly name: string };

export type ChangeSnapshot = {
  readonly changedBy: ReadonlyMap<string, string>;
  readonly names: ReadonlyMap<string, string>;
};

export type ChangeStore = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => ChangeSnapshot;
  readonly destroy: () => void;
};

const changedPaths = (doc: Y.Doc, transaction: Y.Transaction) => {
  const draft = doc.getMap('draft');
  doc.getMap(SHARED);
  const roots = doc.share;
  const paths = new Set<string>();

  transaction.changed.forEach((keys, type) => {
    if (type === roots.get('draft')) {
      keys.forEach(key => {
        if (key !== null && draft.has(key)) {
          paths.add(key);
        }
      });
    }
  });

  for (const type of transaction.changedParentTypes.keys()) {
    let current: typeof type | null = type;

    while (current !== null && current.parent !== roots.get(SHARED)) {
      current = current.parent;
    }

    const path = current?._item?.parentSub;

    if (path) {
      paths.add(path);
    }
  }

  return paths;
};

export function trackChanges(doc: Y.Doc, self: CollabUser) {
  const changedBy = doc.getMap<string>(CHANGED_BY);
  const contributors = doc.getMap<string>(CONTRIBUTORS);

  const onTransaction = (transaction: Y.Transaction) => {
    if (!transaction.local) {
      return;
    }

    const paths = [...changedPaths(doc, transaction)];
    const taken = paths.filter(path => changedBy.get(path) !== self.id);

    if (
      paths.length === 0 ||
      (taken.length === 0 && contributors.get(self.id) === self.name)
    ) {
      return;
    }

    doc.transact(() => {
      taken.forEach(path => changedBy.set(path, self.id));

      if (contributors.get(self.id) !== self.name) {
        contributors.set(self.id, self.name);
      }
    });
  };

  doc.on('afterTransaction', onTransaction);

  return () => doc.off('afterTransaction', onTransaction);
}

export function coEditorsOf(doc: Y.Doc, selfId: string | undefined) {
  return [...doc.getMap<string>(CONTRIBUTORS).keys()].filter(
    id => id !== selfId
  );
}

export function forgetChanges(doc: Y.Doc) {
  doc.getMap(CHANGED_BY).clear();
  doc.getMap(CONTRIBUTORS).clear();
}

export function createChangeStore(doc: Y.Doc): ChangeStore {
  const changedBy = doc.getMap<string>(CHANGED_BY);
  const contributors = doc.getMap<string>(CONTRIBUTORS);
  const listeners = new Set<() => void>();
  const read = (): ChangeSnapshot => ({
    changedBy: new Map(changedBy.entries()),
    names: new Map(contributors.entries()),
  });
  let snapshot = read();

  const onChange = () => {
    snapshot = read();
    listeners.forEach(listener => listener());
  };

  changedBy.observe(onChange);
  contributors.observe(onChange);

  return {
    subscribe: listener => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    snapshot: () => snapshot,
    destroy: () => {
      changedBy.unobserve(onChange);
      contributors.unobserve(onChange);
    },
  };
}
