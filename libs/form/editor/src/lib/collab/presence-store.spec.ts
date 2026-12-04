import {
  applyAwarenessUpdate,
  Awareness,
  encodeAwarenessUpdate,
} from 'y-protocols/awareness';
import * as Y from 'yjs';

import { createPresenceStore, uniquePeers } from './presence-store';

const peer = (clientId: number, id: string) => ({
  clientId,
  id,
  name: id,
  focus: null,
  cursor: undefined,
});

describe('presence store', () => {
  it('lists everyone in the room except this client', () => {
    const awareness = new Awareness(new Y.Doc());
    const other = new Awareness(new Y.Doc());
    const store = createPresenceStore(awareness);

    awareness.setLocalStateField('user', { id: 'me', name: 'Me' });
    other.setLocalStateField('user', { id: 'u2', name: 'Grace' });
    other.setLocalStateField('focus', 'name');
    other.setLocalStateField('cursor', { anchor: {}, head: {} });
    applyAwarenessUpdate(
      awareness,
      encodeAwarenessUpdate(other, [other.clientID]),
      'remote'
    );

    expect(store.peers()).toEqual([
      {
        clientId: other.clientID,
        id: 'u2',
        name: 'Grace',
        focus: 'name',
        cursor: { anchor: {}, head: {} },
      },
    ]);

    store.destroy();
  });

  it('shows a user with several tabs open once', () => {
    expect(
      uniquePeers([peer(1, 'u1'), peer(2, 'u2'), peer(3, 'u1')]).map(
        ({ clientId }) => clientId
      )
    ).toEqual([1, 2]);
  });
});
