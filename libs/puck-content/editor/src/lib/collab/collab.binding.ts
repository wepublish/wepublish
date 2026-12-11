import { Data } from '@puckeditor/core';
import { updateYFragment, ySyncPluginKey } from '@tiptap/y-tiptap';
import {
  readRich,
  sameRichText,
  SEED,
  seedRich,
  SHARED,
} from '@wepublish/form/editor';
import { richtextSchema } from '@wepublish/richtext/editor';
import { digest } from 'lib0/hash/sha256';
import * as Y from 'yjs';

import {
  FlatDocument,
  flattenDocument,
  inflateDocument,
  ROOT_ZONE,
} from './collab.codec';

export const PUCK_LOCAL = Symbol('puck local change');

const PUCK_SEED = Symbol('puck seed');

const EMPTY_RICH = { type: 'doc', content: [] };

type Saved = { rev: string; by: number };

export type PuckDocumentBinding = {
  join(options?: { reset?: boolean }): void;
  push(data: Data): void;
  saved(): void;
  hasLocalEdits(): boolean;
  destroy(): void;
};

type BindOptions = {
  doc: Y.Doc;
  data: Data;
  onRemote: (data: Data) => void;
  onRemoteSaved: () => void;
};

const typesOf = (doc: Y.Doc) => ({
  root: doc.getMap<string>('root'),
  blocks: doc.getMap<string>('blocks'),
  zones: doc.getMap<Y.Array<string>>('zones'),
  shared: doc.getMap<Y.XmlFragment | Y.Text>(SHARED),
  meta: doc.getMap<Saved>('meta'),
});

const writeStructure = (doc: Y.Doc, flat: FlatDocument) => {
  const { root, blocks, zones } = typesOf(doc);

  root.set('props', flat.root);
  flat.blocks.forEach((record, id) => blocks.set(id, record));
  flat.zones.forEach((ids, key) => {
    const list = new Y.Array<string>();

    list.push(ids);
    zones.set(key, list);
  });
};

const contentClientID = (update: Uint8Array) => {
  const hash = digest(update);
  const id = new DataView(hash.buffer, hash.byteOffset, 4).getUint32(0);

  return id === 0 ? 1 : id;
};

const seedUpdate = (flat: FlatDocument) => {
  const build = (clientID: number) => {
    const temp = new Y.Doc();

    temp.clientID = clientID;
    writeStructure(temp, flat);

    const update = Y.encodeStateAsUpdate(temp);

    temp.destroy();

    return update;
  };

  return build(contentClientID(build(1)));
};

const toNode = (value: unknown) => {
  try {
    return richtextSchema().nodeFromJSON(value);
  } catch {
    return null;
  }
};

const reorder = (
  list: Y.Array<string>,
  previous: readonly string[],
  next: readonly string[]
) => {
  const indexOf = (id: string) => list.toArray().indexOf(id);

  for (const id of previous) {
    const index = next.includes(id) ? -1 : indexOf(id);

    if (index >= 0) {
      list.delete(index, 1);
    }
  }

  next.forEach((id, position) => {
    const anchor = position === 0 ? -1 : indexOf(next[position - 1]);
    const target = anchor + 1;

    if (list.length > target && list.get(target) === id) {
      return;
    }

    const current = indexOf(id);

    if (current >= 0) {
      list.delete(current, 1);
    }

    list.insert(current >= 0 && current < target ? target - 1 : target, [id]);
  });
};

export function bindPuckDocument({
  doc,
  data,
  onRemote,
  onRemoteSaved,
}: BindOptions): PuckDocumentBinding {
  const types = typesOf(doc);
  const initial = flattenDocument(data);
  let last = initial;
  let localEdits = false;
  let joined = false;

  const richOf = (key: string) => {
    const fragment = types.shared.get(key);

    return fragment instanceof Y.XmlFragment ?
        (readRich(fragment, last.rich.get(key)) ?? EMPTY_RICH)
      : last.rich.get(key);
  };

  const readFlat = (): FlatDocument => {
    const flat: FlatDocument = {
      root: types.root.get('props') ?? '{}',
      blocks: new Map(types.blocks.entries()),
      zones: new Map(
        [...types.zones.entries()].map(([key, list]) => [key, list.toArray()])
      ),
      rich: new Map(),
    };

    types.shared.forEach((_, key) => flat.rich.set(key, richOf(key)));

    return flat;
  };

  const applyRemote = () => {
    const flat = readFlat();
    const next = inflateDocument(flat, key => flat.rich.get(key));

    last = flattenDocument(next);
    onRemote(next);
  };

  const writeRich = (key: string, value: unknown) => {
    const fragment = types.shared.get(key);

    if (!(fragment instanceof Y.XmlFragment)) {
      seedRich(doc, key, value);

      return;
    }

    const node = toNode(value);

    if (node && !sameRichText(readRich(fragment, null) ?? EMPTY_RICH, value)) {
      updateYFragment(doc, fragment, node, {
        mapping: new Map(),
        isOMark: new Map(),
      });
    }
  };

  const push = (next: Data) => {
    const flat = flattenDocument(next);
    let changed = false;

    doc.transact(() => {
      if (flat.root !== last.root) {
        types.root.set('props', flat.root);
        changed = true;
      }

      flat.blocks.forEach((record, id) => {
        if (last.blocks.get(id) !== record) {
          types.blocks.set(id, record);
          changed = true;
        }
      });

      last.blocks.forEach((_, id) => {
        if (!flat.blocks.has(id)) {
          types.blocks.delete(id);
          changed = true;
        }
      });

      new Set([...last.zones.keys(), ...flat.zones.keys()]).forEach(key => {
        const previous = last.zones.get(key) ?? [];
        const ids = flat.zones.get(key) ?? [];

        if (previous.join('\0') === ids.join('\0')) {
          return;
        }

        let list = types.zones.get(key);

        if (!list) {
          list = new Y.Array<string>();
          types.zones.set(key, list);
        }

        reorder(list, previous, ids);
        changed = true;
      });

      flat.rich.forEach((value, key) => {
        const previous = last.rich.get(key);

        if (previous === undefined || !sameRichText(previous, value)) {
          writeRich(key, value);
          changed = true;
        }
      });
    }, PUCK_LOCAL);

    last = flat;
    localEdits ||= changed;
  };

  const seed = () => {
    Y.applyUpdate(doc, seedUpdate(last), PUCK_SEED);
    last.rich.forEach((value, key) => seedRich(doc, key, value));
  };

  const reset = () => {
    last = initial;
    doc.transact(() => {
      types.blocks.clear();
      types.zones.clear();
      writeStructure(doc, initial);
      initial.rich.forEach((value, key) => writeRich(key, value));
    }, PUCK_LOCAL);
  };

  const saved = () => {
    types.meta.set('saved', { rev: crypto.randomUUID(), by: doc.clientID });
    localEdits = false;
  };

  const onTransaction = (transaction: Y.Transaction) => {
    const origin = transaction.origin;

    if (
      !joined ||
      origin === PUCK_LOCAL ||
      origin === PUCK_SEED ||
      origin === SEED ||
      origin === ySyncPluginKey
    ) {
      return;
    }

    const roots: object[] = [
      types.root,
      types.blocks,
      types.zones,
      types.shared,
    ];
    const touched = [
      ...transaction.changed.keys(),
      ...transaction.changedParentTypes.keys(),
    ].some(type => roots.some(root => isInside(type, root)));

    if (touched) {
      applyRemote();
    }

    const meta: object = types.meta;

    if ([...transaction.changed.keys()].some(type => type === meta)) {
      const latest = types.meta.get('saved');

      if (latest && latest.by !== doc.clientID) {
        localEdits = false;
        onRemoteSaved();
      }
    }
  };

  doc.on('afterTransaction', onTransaction);

  return {
    join: ({ reset: replace = false } = {}) => {
      joined = true;

      if (replace) {
        reset();
        saved();

        return;
      }

      if (!types.zones.has(ROOT_ZONE)) {
        seed();

        return;
      }

      applyRemote();
    },
    push: next => {
      if (joined) {
        push(next);
      }
    },
    saved,
    hasLocalEdits: () => localEdits,
    destroy: () => doc.off('afterTransaction', onTransaction),
  };
}

type Parented = { _item: Y.Item | null };

const parentOf = (type: Parented): Parented | null => {
  const parent = type._item?.parent;

  return parent instanceof Y.AbstractType ? parent : null;
};

const isInside = (type: Parented, root: object) => {
  for (
    let current: Parented | null = type;
    current;
    current = parentOf(current)
  ) {
    if (current === root) {
      return true;
    }
  }

  return false;
};
