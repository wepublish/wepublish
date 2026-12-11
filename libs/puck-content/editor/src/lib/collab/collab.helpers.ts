import type { Peer } from '@wepublish/form/editor';
import type { Awareness } from 'y-protocols/awareness';
import type * as Y from 'yjs';
import { createContext, useContext } from 'react';

import type { PuckDocumentBinding } from './collab.binding';

export type PuckCollabRoom = {
  resource: string;
  id: string;
  reset?: boolean;
  onRemoteSave?: () => void;
};

export type PuckCollabState = {
  doc: Y.Doc;
  awareness: Awareness;
  binding: PuckDocumentBinding;
  remoteSaves: number;
};

export const PuckCollabRoomContext = createContext<PuckCollabRoom | null>(null);

export const PuckCollabContext = createContext<PuckCollabState | null>(null);

export const usePuckCollab = () => useContext(PuckCollabContext);

export const roomOf = ({
  resource,
  id,
}: Pick<PuckCollabRoom, 'resource' | 'id'>) => `${resource}:${id}`;

export const peerOutlineCss = (
  peers: readonly Peer[],
  colorOf: (id: string) => string
) =>
  peers
    .filter(peer => peer.focus)
    .map(
      peer =>
        `[data-puck-component=${JSON.stringify(peer.focus)}] { outline: 2px solid ${colorOf(peer.id)} !important; outline-offset: 2px; }`
    )
    .join('\n');
