import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import {
  CollabContext,
  useSharedLeaf,
  type CollabState,
  type SharedType,
} from './collab-context';
import { createChangeStore } from './attribution';
import { createPresenceStore } from './presence-store';
import { SHARED } from './seed';

function setup() {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  const shared = doc.getMap<SharedType>(SHARED);
  const state: CollabState = {
    doc,
    shared,
    registry: new Map(),
    awareness,
    presence: createPresenceStore(awareness),
    changes: createChangeStore(doc),
    self: () => undefined,
    unavailable: false,
    kinds: new Map([
      ['name', 'text'],
      ['body', 'richText'],
    ]),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CollabContext.Provider value={state}>{children}</CollabContext.Provider>
  );

  return { shared, wrapper };
}

describe('useSharedLeaf', () => {
  it('returns the shared text of a text leaf', () => {
    const { shared, wrapper } = setup();
    const text = shared.set('name', new Y.Text('Konzert'));
    const { result } = renderHook(() => useSharedLeaf('name'), { wrapper });

    expect(result.current).toBe(text);
  });

  it('ignores shared types at paths the local schema does not share', () => {
    const { shared, wrapper } = setup();

    shared.set('password', new Y.Text('planted'));

    const { result } = renderHook(() => useSharedLeaf('password'), {
      wrapper,
    });

    expect(result.current).toBeNull();
  });

  it('ignores a shared type of the wrong kind', () => {
    const { shared, wrapper } = setup();

    shared.set('name', new Y.XmlFragment());
    shared.set('body', new Y.Text('x'));

    const { result } = renderHook(
      () => [useSharedLeaf('name'), useSharedLeaf('body')],
      { wrapper }
    );

    expect(result.current).toEqual([null, null]);
  });
});
