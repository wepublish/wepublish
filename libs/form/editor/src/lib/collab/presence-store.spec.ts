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
  image: null,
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
        image: null,
        focus: 'name',
        cursor: { anchor: {}, head: {} },
      },
    ]);

    store.destroy();
  });

  it('passes on the profile picture the server set and nothing else', () => {
    const awareness = new Awareness(new Y.Doc());
    const store = createPresenceStore(awareness);
    const remote = (clientID: number, user: unknown) => {
      const doc = new Y.Doc();

      doc.clientID = clientID;

      const other = new Awareness(doc);

      other.setLocalStateField('user', user);
      applyAwarenessUpdate(
        awareness,
        encodeAwarenessUpdate(other, [clientID]),
        'remote'
      );
    };

    remote(101, {
      id: 'u2',
      name: 'Grace',
      image: 'https://media.test/g.webp',
    });
    remote(102, { id: 'u3', name: 'Ada', image: 42 });

    expect(store.peers().map(({ id, image }) => [id, image])).toEqual([
      ['u2', 'https://media.test/g.webp'],
      ['u3', null],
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
