import { getByText, queryByText } from '@testing-library/react';
import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
} from 'y-protocols/awareness';
import * as Y from 'yjs';

import { createCaretOverlay } from './caret-overlay';
import { peerColor } from './peer-color';

const cleanups: (() => void)[] = [];

function setup() {
  const doc = new Y.Doc();
  const ytext = new Y.Text('Konzert');
  const other = new Y.Text('Bar');
  const shared = doc.getMap<Y.Text>('shared');

  shared.set('name', ytext);
  shared.set('slug', other);

  const root = document.createElement('div');
  const el = document.createElement('input');

  el.value = 'Konzert';
  root.append(el);
  document.body.append(root);

  const awareness = new Awareness(doc);
  const destroy = createCaretOverlay({
    el,
    ytext,
    doc,
    awareness,
    path: 'name',
  });

  cleanups.push(() => {
    destroy();
    awareness.destroy();
    root.remove();
  });

  const join = (
    user: { id: string; name: string },
    focus: string,
    type: Y.Text,
    anchor: number,
    head = anchor
  ) => {
    const remote = new Awareness(new Y.Doc());

    remote.setLocalState({
      user,
      focus,
      cursor: {
        anchor: Y.relativePositionToJSON(
          Y.createRelativePositionFromTypeIndex(type, anchor)
        ),
        head: Y.relativePositionToJSON(
          Y.createRelativePositionFromTypeIndex(type, head)
        ),
      },
    });
    applyAwarenessUpdate(
      awareness,
      encodeAwarenessUpdate(remote, [remote.clientID]),
      'remote'
    );
    remote.destroy();
  };

  const overlay = () => root.querySelector<HTMLElement>('[aria-hidden="true"]');

  return { root, ytext, other, awareness, join, overlay, destroy };
}

afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup());
});

describe('createCaretOverlay', () => {
  it('adds a hidden overlay next to the input that ignores the pointer', () => {
    const { overlay } = setup();

    expect(overlay()).not.toBeNull();
    expect(overlay()?.style.pointerEvents).toBe('none');
  });

  it('labels a peer caret in this field with their name and colour', () => {
    const { join, overlay, ytext } = setup();

    join({ id: 'u1', name: 'Ada Lovelace' }, 'name', ytext, 3, 5);

    const label = getByText(overlay() as HTMLElement, 'Ada Lovelace');

    expect(label.parentElement?.style.backgroundColor).toBe(peerColor('u1'));
  });

  it('draws only peers whose cursor resolves into this text', () => {
    const { join, overlay, other, ytext } = setup();

    join({ id: 'u1', name: 'Ada Lovelace' }, 'name', ytext, 3);
    join({ id: 'u2', name: 'Grace Hopper' }, 'name', other, 1);
    join({ id: 'u3', name: 'Alan Turing' }, 'slug', ytext, 2);

    const layer = overlay() as HTMLElement;

    expect(getByText(layer, 'Ada Lovelace')).toBeInTheDocument();
    expect(queryByText(layer, 'Grace Hopper')).toBeNull();
    expect(queryByText(layer, 'Alan Turing')).toBeNull();
  });

  it('survives a peer selection beyond the value the input shows yet', () => {
    const { join, overlay, ytext, root } = setup();

    (root.querySelector('input') as HTMLInputElement).value = 'Ko';
    join({ id: 'u1', name: 'Ada Lovelace' }, 'name', ytext, 3, 7);

    expect(
      getByText(overlay() as HTMLElement, 'Ada Lovelace')
    ).toBeInTheDocument();
  });

  it('removes the overlay on destroy', () => {
    const { overlay, destroy } = setup();

    destroy();

    expect(overlay()).toBeNull();
  });
});
