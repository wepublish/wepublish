import { fireEvent } from '@testing-library/react';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import type { LeafRegistry } from './collab-context';
import { TYPING } from './draft-binding';
import { bindTextInput } from './text-input-binding';

function link(a: Y.Doc, b: Y.Doc) {
  const relay = (to: Y.Doc) => (update: Uint8Array, origin: unknown) => {
    if (origin !== 'relay') {
      Y.applyUpdate(to, update, 'relay');
    }
  };

  Y.applyUpdate(b, Y.encodeStateAsUpdate(a), 'relay');
  a.on('update', relay(b));
  b.on('update', relay(a));
}

const bound: (() => void)[] = [];

function setup(type = 'text', initial = 'Konzert') {
  const doc = new Y.Doc();
  const peer = new Y.Doc();
  const ytext = new Y.Text(initial);

  doc.getMap<Y.Text>('shared').set('name', ytext);
  link(doc, peer);

  const remote = peer.getMap<Y.Text>('shared').get('name') as Y.Text;
  const el = document.createElement('input');

  el.type = type;
  el.value = initial;
  document.body.append(el);

  const awareness = new Awareness(doc);
  const registry: LeafRegistry = new Map();
  const destroy = bindTextInput({
    el,
    ytext,
    doc,
    awareness,
    path: 'name',
    registry,
  });

  bound.push(() => {
    destroy();
    awareness.destroy();
    el.remove();
  });

  return { doc, ytext, remote, el, awareness, registry, destroy };
}

const caretAt = (el: HTMLInputElement, index: number) => {
  el.focus();
  el.setSelectionRange(index, index);
};

const localCursor = (awareness: Awareness, doc: Y.Doc) => {
  const cursor = awareness.getLocalState()?.['cursor'] as
    { anchor: unknown; head: unknown } | null | undefined;

  if (cursor === null || cursor === undefined) {
    return cursor;
  }

  const resolve = (json: unknown) =>
    Y.createAbsolutePositionFromRelativePosition(
      Y.createRelativePositionFromJSON(json),
      doc
    )?.index;

  return { anchor: resolve(cursor.anchor), head: resolve(cursor.head) };
};

afterEach(() => {
  bound.splice(0).forEach(destroy => destroy());
});

describe('bindTextInput', () => {
  it('shifts the caret for a remote insert before it and keeps it for one after it', () => {
    const { remote, el } = setup();

    caretAt(el, 3);
    remote.insert(0, '?');

    expect(el.value).toBe('?Konzert');
    expect(el.selectionStart).toBe(4);

    remote.insert(6, '-');

    expect(el.value).toBe('?Konze-rt');
    expect(el.selectionStart).toBe(4);
    expect(el.selectionEnd).toBe(4);
  });

  it('keeps the caret in place when a peer inserts right at it', () => {
    const { remote, el } = setup();

    caretAt(el, 3);
    remote.insert(3, 'xx');

    expect(el.value).toBe('Konxxzert');
    expect(el.selectionStart).toBe(3);
  });

  it('writes the input before the transaction finishes', () => {
    const { doc, remote, el } = setup();
    let seen: string | undefined;

    doc.on('afterTransaction', () => {
      seen = el.value;
    });
    remote.insert(7, '!');

    expect(seen).toBe('Konzert!');
  });

  it('does not write the input for local typing', () => {
    const { doc, ytext, el } = setup();

    el.value = 'Konzert';
    doc.transact(() => ytext.insert(7, '!'), TYPING);

    expect(el.value).toBe('Konzert');
  });

  it('keeps both texts when a peer edits during a composition', () => {
    const { ytext, remote, el, registry } = setup();

    caretAt(el, 7);
    fireEvent.compositionStart(el);

    expect(registry.get('name')?.composing?.()).toBe(true);

    el.value = 'Konzerté';
    el.setSelectionRange(8, 8);
    remote.insert(0, '?');

    expect(el.value).toBe('Konzerté');
    expect(ytext.toString()).toBe('?Konzert');

    fireEvent.compositionEnd(el);

    expect(registry.get('name')?.composing?.()).toBe(false);
    expect(ytext.toString()).toBe('?Konzerté');
    expect(remote.toString()).toBe('?Konzerté');
    expect(el.value).toBe('?Konzerté');
    expect(el.selectionStart).toBe(9);
  });

  it('keeps a peer edit when a composition rewrites the text before the caret', () => {
    const { ytext, remote, el } = setup('text', 'teh');

    caretAt(el, 3);
    fireEvent.compositionStart(el);
    remote.insert(0, 'Breaking: ');
    el.value = 'the';
    el.setSelectionRange(3, 3);
    fireEvent.compositionEnd(el);

    expect(ytext.toString()).toBe('Breaking: the');
    expect(remote.toString()).toBe('Breaking: the');
    expect(el.value).toBe('Breaking: the');
  });

  it('leaves the scroll position to the browser while the input is focused', () => {
    const { remote, el } = setup();
    const scrolled = vi.fn();

    Object.defineProperty(el, 'scrollLeft', {
      configurable: true,
      get: () => 40,
      set: scrolled,
    });
    caretAt(el, 7);
    remote.insert(0, '?');

    expect(scrolled).not.toHaveBeenCalled();
  });

  it('restores the selection that undo takes back', () => {
    const { doc, ytext, el } = setup('text', 'Das Konzert heute');

    el.focus();
    el.setSelectionRange(4, 11);
    el.dispatchEvent(
      new InputEvent('beforeinput', { inputType: 'insertText', data: 'Fest' })
    );
    doc.transact(() => {
      ytext.delete(4, 7);
      ytext.insert(4, 'Fest');
    }, TYPING);
    el.value = 'Das Fest heute';
    el.setSelectionRange(8, 8);

    fireEvent.keyDown(el, { key: 'z', metaKey: true });

    expect(el.value).toBe('Das Konzert heute');
    expect(el.selectionStart).toBe(4);
    expect(el.selectionEnd).toBe(11);
  });

  it('publishes the cursor of an input that is already focused when it binds', () => {
    const doc = new Y.Doc();
    const ytext = doc
      .getMap<Y.Text>('shared')
      .set('name', new Y.Text('Konzert'));
    const el = document.createElement('input');

    el.value = 'Konzert';
    document.body.append(el);
    caretAt(el, 2);

    const awareness = new Awareness(doc);
    const destroy = bindTextInput({
      el,
      ytext,
      doc,
      awareness,
      path: 'name',
      registry: new Map(),
    });

    bound.push(() => {
      destroy();
      awareness.destroy();
      el.remove();
    });

    expect(localCursor(awareness, doc)).toEqual({ anchor: 2, head: 2 });
  });

  it('undoes only local typing, not a peer edit', () => {
    const { doc, ytext, remote, el } = setup();

    caretAt(el, 7);
    doc.transact(() => ytext.insert(7, '!'), TYPING);
    el.value = 'Konzert!';
    remote.insert(0, '?');

    expect(el.value).toBe('?Konzert!');

    fireEvent.keyDown(el, { key: 'z', metaKey: true });

    expect(ytext.toString()).toBe('?Konzert');
    expect(el.value).toBe('?Konzert');
    expect(el.selectionStart).toBe(8);

    fireEvent.keyDown(el, { key: 'z', metaKey: true, shiftKey: true });

    expect(el.value).toBe('?Konzert!');
  });

  it('undoes on the history input events', () => {
    const { doc, ytext, el } = setup();

    caretAt(el, 7);
    doc.transact(() => ytext.insert(7, '!'), TYPING);
    el.value = 'Konzert!';

    const event = new InputEvent('beforeinput', {
      inputType: 'historyUndo',
      cancelable: true,
    });

    el.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(el.value).toBe('Konzert');
  });

  it('publishes the selection and clears it on blur only while it is ours', () => {
    const { doc, el, awareness } = setup();

    el.focus();
    el.setSelectionRange(2, 5);
    fireEvent.select(el);

    expect(localCursor(awareness, doc)).toEqual({ anchor: 2, head: 5 });

    fireEvent.blur(el);

    expect(localCursor(awareness, doc)).toBeNull();

    const other = doc.getText('other');

    other.insert(0, 'abc');

    const elsewhere = {
      anchor: Y.relativePositionToJSON(
        Y.createRelativePositionFromTypeIndex(other, 1)
      ),
      head: Y.relativePositionToJSON(
        Y.createRelativePositionFromTypeIndex(other, 1)
      ),
    };

    awareness.setLocalStateField('cursor', elsewhere);
    fireEvent.blur(el);

    expect(awareness.getLocalState()?.['cursor']).toEqual(elsewhere);
  });

  it('reports the caret to the registry and unregisters on destroy', () => {
    const { el, registry, destroy } = setup();

    caretAt(el, 4);

    expect(registry.get('name')?.caret?.()).toBe(4);

    destroy();

    expect(registry.has('name')).toBe(false);
  });

  it('syncs an email input without a caret', () => {
    const { remote, el, awareness } = setup('email', 'a@b.ch');

    el.focus();
    fireEvent.select(el);

    expect(() => remote.insert(0, 'x')).not.toThrow();
    expect(el.value).toBe('xa@b.ch');
    expect(awareness.getLocalState()?.['cursor']).toBeUndefined();
  });
});
