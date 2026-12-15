import type { Node } from '@tiptap/pm/model';
import { prosemirrorToYXmlFragment } from '@tiptap/y-tiptap';
import { richtextSchema } from '@wepublish/richtext/editor';
import { toBase64 } from 'lib0/buffer';
import { digest } from 'lib0/hash/sha256';
import * as Y from 'yjs';
import type { SharedType } from './collab-context';
import { encodeDraft } from './draft-codec';
import { canonicalRich, normalizeRich } from './rich-value';

export const SEED = Symbol('seed shared leaf');

export const SHARED = 'shared';

export const BASE = 'base';

const encoder = new TextEncoder();

const fingerprint = (source: string) =>
  toBase64(digest(encoder.encode(source)));

export const textBase = (value: unknown) =>
  fingerprint(typeof value === 'string' ? value : '');

export const richBase = (value: unknown) =>
  fingerprint(canonicalRich(value) ?? encodeDraft(value));

const buildUpdate = (
  clientID: number,
  path: string,
  base: string,
  create: () => SharedType,
  fill?: (type: SharedType) => void
) => {
  const temp = new Y.Doc();

  temp.clientID = clientID;
  const type = temp.getMap<SharedType>(SHARED).set(path, create());

  fill?.(type);
  temp.getMap<string>(BASE).set(path, base);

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
  base: string,
  create: () => SharedType,
  fill?: (type: SharedType) => void
) {
  if (doc.getMap(SHARED).has(path)) {
    return;
  }

  const id = contentClientID(path, buildUpdate(1, path, base, create, fill));

  Y.applyUpdate(doc, buildUpdate(id, path, base, create, fill), SEED);
}

export function seedText(doc: Y.Doc, path: string, value: unknown) {
  seed(
    doc,
    path,
    textBase(value),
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
    richBase(value),
    () => new Y.XmlFragment(),
    fragment => prosemirrorToYXmlFragment(node, fragment as Y.XmlFragment)
  );
}
