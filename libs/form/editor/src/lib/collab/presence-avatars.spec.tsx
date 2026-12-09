import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import { CollabContext, type CollabState } from './collab-context';
import { peerColor } from './peer-color';
import { PresenceAvatars } from './presence-avatars';
import type { Peer, PresenceStore } from './presence-store';

const peer = (id: string, name: string, image: string | null): Peer => ({
  clientId: id.length,
  id,
  name,
  image,
  focus: null,
  cursor: undefined,
});

function renderWith(peers: Peer[]) {
  const doc = new Y.Doc();
  const presence: PresenceStore = {
    subscribe: () => () => undefined,
    peers: () => peers,
    destroy: () => undefined,
  };
  const state: CollabState = {
    doc,
    shared: doc.getMap(),
    registry: new Map(),
    awareness: new Awareness(doc),
    presence,
    unavailable: false,
    kinds: new Map(),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CollabContext.Provider value={state}>{children}</CollabContext.Provider>
  );

  return render(<PresenceAvatars />, { wrapper });
}

describe('PresenceAvatars', () => {
  it('shows the profile picture of a peer who has one and initials otherwise', () => {
    const { container } = renderWith([
      peer('u1', 'Grace Hopper', 'https://media.test/grace.webp'),
      peer('u22', 'Ada Lovelace', null),
    ]);

    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'https://media.test/grace.webp'
    );
    expect(screen.getByText('AL')).toBeInTheDocument();
    expect(screen.queryByText('GH')).not.toBeInTheDocument();
  });

  it('gives each avatar the colour of the caret and field badge of that peer', () => {
    renderWith([
      peer('u1', 'Grace Hopper', 'https://media.test/grace.webp'),
      peer('u22', 'Ada Lovelace', null),
    ]);

    expect(screen.getByText('AL')).toHaveStyle({
      backgroundColor: peerColor('u22'),
      borderColor: peerColor('u22'),
    });
    expect(screen.getByAltText('Grace Hopper').parentElement).toHaveStyle({
      borderColor: peerColor('u1'),
    });
  });
});
