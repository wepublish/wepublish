import * as Y from 'yjs';

import { SEED, seedRich, seedText } from './seed';

function link(a: Y.Doc, b: Y.Doc) {
  const relay = (to: Y.Doc) => (update: Uint8Array, origin: unknown) => {
    if (origin !== 'relay') {
      Y.applyUpdate(to, update, 'relay');
    }
  };

  Y.applyUpdate(b, Y.encodeStateAsUpdate(a), 'relay');
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b), 'relay');
  a.on('update', relay(b));
  b.on('update', relay(a));
}

const shared = (doc: Y.Doc) => doc.getMap<Y.Text>('shared');

describe('seedText', () => {
  it('keeps a fingerprint of the seeded text instead of a second copy', () => {
    const doc = new Y.Doc();

    seedText(doc, 'name', 'Konzert');

    expect(doc.getMap<string>('base').get('name')).not.toContain('Konzert');
  });

  it('seeds the same value only once when both peers seed before syncing', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();

    seedText(a, 'name', 'Konzert');
    seedText(b, 'name', 'Konzert');
    link(a, b);

    expect(shared(a).get('name')?.toString()).toBe('Konzert');
    expect(shared(b).get('name')?.toString()).toBe('Konzert');
    expect(Y.encodeStateVector(a)).toEqual(Y.encodeStateVector(b));
  });

  it('resolves different seeds to one whole value without concatenating', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();

    seedText(a, 'name', 'Konzert');
    seedText(b, 'name', 'Konzert neu');
    link(a, b);

    const value = shared(a).get('name')?.toString();

    expect(['Konzert', 'Konzert neu']).toContain(value);
    expect(shared(b).get('name')?.toString()).toBe(value);
    expect([...shared(a).keys()]).toEqual(['name']);
  });

  it('does nothing when the key is already seeded', () => {
    const doc = new Y.Doc();

    seedText(doc, 'name', 'Konzert');

    const before = Y.encodeStateVector(doc);
    const text = shared(doc).get('name');

    seedText(doc, 'name', 'Other');

    expect(Y.encodeStateVector(doc)).toEqual(before);
    expect(shared(doc).get('name')).toBe(text);
  });

  it('seeds under its own client id and with the seed origin', () => {
    const doc = new Y.Doc();
    const origins: unknown[] = [];

    doc.on('afterTransaction', transaction => origins.push(transaction.origin));
    seedText(doc, 'name', 'Konzert');

    expect(origins).toEqual([SEED]);
    expect(
      Y.decodeStateVector(Y.encodeStateVector(doc)).has(doc.clientID)
    ).toBe(false);
  });

  it('seeds a non-string value as empty text', () => {
    const doc = new Y.Doc();

    seedText(doc, 'name', null);

    expect(shared(doc).get('name')?.toString()).toBe('');
  });
});

describe('seedRich', () => {
  it('keeps a fingerprint of the seeded document instead of a second copy', () => {
    const doc = new Y.Doc();

    seedRich(doc, 'body', document);

    expect(doc.getMap<string>('base').get('body')).not.toContain('Titel');
  });

  const rich = (doc: Y.Doc) => doc.getMap<Y.XmlFragment>('shared');
  const document = {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Titel' }],
      },
    ],
  };

  it('seeds the same document only once when both peers seed before syncing', () => {
    const a = new Y.Doc();
    const b = new Y.Doc();

    seedRich(a, 'body', document);
    seedRich(b, 'body', document);
    link(a, b);

    expect(rich(a).get('body')?.length).toBe(2);
    expect(rich(b).get('body')?.toString()).toBe(
      rich(a).get('body')?.toString()
    );
    expect(Y.encodeStateVector(a)).toEqual(Y.encodeStateVector(b));
  });

  it('ends the seeded document in a paragraph', () => {
    const doc = new Y.Doc();

    seedRich(doc, 'body', document);

    const fragment = rich(doc).get('body');
    const last = fragment?.get((fragment?.length ?? 0) - 1);

    expect(last instanceof Y.XmlElement ? last.nodeName : undefined).toBe(
      'paragraph'
    );
  });

  it('seeds null as one empty paragraph', () => {
    const doc = new Y.Doc();

    seedRich(doc, 'body', null);

    expect(rich(doc).get('body')?.toString()).toBe('<paragraph></paragraph>');
  });

  it('leaves a malformed document unseeded', () => {
    const doc = new Y.Doc();

    seedRich(doc, 'body', { type: 'doc', content: [{ type: 'nope' }] });

    expect(rich(doc).has('body')).toBe(false);
  });
});
