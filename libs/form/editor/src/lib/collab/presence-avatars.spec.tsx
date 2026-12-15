import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { Awareness } from 'y-protocols/awareness';
import * as Y from 'yjs';

import { CONTRIBUTORS, createChangeStore } from './attribution';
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

const people = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    peer(`u${index + 1}`, `Person ${index + 1}`, null)
  );

function renderWith(peers: Peer[], doc = new Y.Doc()) {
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
    changes: createChangeStore(doc),
    self: () => ({ id: 'me', name: 'Me Myself' }),
    unavailable: false,
    kinds: new Map(),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CollabContext.Provider value={state}>{children}</CollabContext.Provider>
  );

  return render(<PresenceAvatars />, { wrapper });
}

describe('PresenceAvatars', () => {
  it('names who changed something since the last save, even after they left, but not oneself', () => {
    const doc = new Y.Doc();
    doc.getMap(CONTRIBUTORS).set('me', 'Me Myself');
    doc.getMap(CONTRIBUTORS).set('u2', 'Grace Hopper');

    renderWith([], doc);

    expect(screen.getByText('form.collab.unsaved')).toBeInTheDocument();
  });

  it('says nothing about changes while only oneself changed something', () => {
    const doc = new Y.Doc();
    doc.getMap(CONTRIBUTORS).set('me', 'Me Myself');

    const { container } = renderWith([], doc);

    expect(container).toBeEmptyDOMElement();
  });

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

  it('fills an avatar without a picture with the colour of that peer', () => {
    renderWith([peer('u22', 'Ada Lovelace', null)]);

    expect(screen.getByText('AL')).toHaveStyle({
      backgroundColor: peerColor('u22'),
    });
  });

  it('stacks each avatar over the one to its left, with the overflow on top', () => {
    renderWith(people(6));

    const layers = [
      screen.getByText('P1'),
      screen.getByText('P2'),
      screen.getByText('P3'),
      screen.getByRole('button', { name: 'form.collab.more' }),
    ].map(element => Number(getComputedStyle(element).zIndex));

    expect(layers).toEqual([...layers].sort((a, b) => a - b));
    expect(new Set(layers).size).toBe(layers.length);
  });

  it('lists the people behind the overflow when it is clicked', async () => {
    renderWith(people(6));

    expect(screen.queryByText('Person 5')).not.toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'form.collab.more' })
    );

    const list = within(screen.getByRole('list'));

    expect(list.getAllByRole('listitem').map(item => item.textContent)).toEqual(
      ['P4Person 4', 'P5Person 5', 'P6Person 6']
    );
  });
});
