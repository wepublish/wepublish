import type { Node } from '@tiptap/pm/model';
import { prosemirrorToYXmlFragment } from '@tiptap/y-tiptap';
import { richtextSchema } from '@wepublish/richtext/editor';
import { digest } from 'lib0/hash/sha256';
import * as Y from 'yjs';
import type { SharedType } from './collab-context';
import { encodeDraft } from './draft-codec';
import { normalizeRich } from './rich-value';

export const SEED = Symbol('seed shared leaf');

export const SHARED = 'shared';

export const BASE = 'base';

const encoder = new TextEncoder();

const buildUpdate = (
  clientID: number,
  path: string,
  value: unknown,
  create: () => SharedType,
  fill?: (type: SharedType) => void
) => {
  const temp = new Y.Doc();

  temp.clientID = clientID;
  const type = temp.getMap<SharedType>(SHARED).set(path, create());

  fill?.(type);
  temp.getMap<string>(BASE).set(path, encodeDraft(value));

  const update = Y.encodeStateAsUpdate(temp);

  temp.destroy();

  return update;
};

const contentClientID = (path: string, update: Uint8Array) => {
  const prefix = encoder.encode(`${path}\0`);
  const data = new Uint8Array(prefix.length + update.length);

  data.set(prefix);
  data.set(update, prefix.length);

  const hash = digest(data);
  const id = new DataView(hash.buffer, hash.byteOffset, 4).getUint32(0);

  return id === 0 ? 1 : id;
};

function seed(
  doc: Y.Doc,
  path: string,
  value: unknown,
  create: () => SharedType,
  fill?: (type: SharedType) => void
) {
  if (doc.getMap(SHARED).has(path)) {
    return;
  }

  const id = contentClientID(path, buildUpdate(1, path, value, create, fill));

  Y.applyUpdate(doc, buildUpdate(id, path, value, create, fill), SEED);
}

export function seedText(doc: Y.Doc, path: string, value: unknown) {
  seed(
    doc,
    path,
    value,
    () => new Y.Text(typeof value === 'string' ? value : '')
  );
}

export function seedRich(doc: Y.Doc, path: string, value: unknown) {
  let node: Node;

  try {
    node = richtextSchema().nodeFromJSON(normalizeRich(value));
  } catch {
    return;
  }

  seed(
    doc,
    path,
    value,
    () => new Y.XmlFragment(),
    fragment => prosemirrorToYXmlFragment(node, fragment as Y.XmlFragment)
  );
}
