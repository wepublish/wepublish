import { createUsePuck, Data, useGetPuck } from '@puckeditor/core';
import {
  CollabContext,
  CollabState,
  CollabTransportContext,
  createPresenceStore,
  peerColor,
  SHARED,
  usePeers,
} from '@wepublish/form/editor';
import {
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as Y from 'yjs';

import { bindPuckDocument } from './collab.binding';
import {
  peerOutlineCss,
  PuckCollabContext,
  PuckCollabRoomContext,
  PuckCollabState,
  roomOf,
} from './collab.helpers';

const usePuck = createUsePuck();

type Session = {
  collab: CollabState;
  puck: PuckCollabState;
};

export const PuckCollaboration = ({ children }: { children: ReactNode }) => {
  const room = useContext(PuckCollabRoomContext);
  const transport = useContext(CollabTransportContext);
  const getPuck = useGetPuck();
  const data = usePuck(puck => puck.appState.data);
  const selectedId = usePuck(puck => puck.selectedItem?.props.id ?? null);
  const dragging = usePuck(puck => puck.appState.ui.isDragging);
  const [session, setSession] = useState<Session | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [remoteSaves, setRemoteSaves] = useState(0);
  const pending = useRef<Data | null>(null);

  const roomName = room ? roomOf(room) : null;
  const reset = !!room?.reset;
  const onRemoteSave = room?.onRemoteSave;

  useEffect(() => {
    if (!roomName || !transport) {
      return;
    }

    const doc = new Y.Doc();
    const connection = transport(roomName, doc, () => setUnavailable(true));

    if (!connection) {
      doc.destroy();

      return;
    }

    const apply = (next: Data) => {
      const puck = getPuck();

      if (puck.appState.ui.isDragging) {
        pending.current = next;

        return;
      }

      const selected = puck.selectedItem?.props.id;

      puck.dispatch({ type: 'setData', data: next, recordHistory: false });

      if (selected) {
        puck.dispatch({
          type: 'setUi',
          ui: { itemSelector: getPuck().getSelectorForId(selected) ?? null },
          recordHistory: false,
        });
      }
    };

    const binding = bindPuckDocument({
      doc,
      data: getPuck().appState.data,
      onRemote: apply,
      onRemoteSaved: () => setRemoteSaves(count => count + 1),
    });
    const presence = createPresenceStore(connection.awareness);
    let active = true;

    connection.synced.then(() => {
      if (!active) {
        return;
      }

      binding.join({ reset });
      setSession({
        collab: {
          doc,
          shared: doc.getMap(SHARED),
          registry: new Map(),
          awareness: connection.awareness,
          presence,
          unavailable: false,
          kinds: new Map(),
        },
        puck: { doc, awareness: connection.awareness, binding, remoteSaves: 0 },
      });
    });

    return () => {
      active = false;
      setSession(null);
      binding.destroy();
      presence.destroy();
      connection.destroy();
      doc.destroy();
    };
  }, [roomName, reset, transport, getPuck]);

  useEffect(() => {
    session?.puck.binding.push(data);
  }, [session, data]);

  useEffect(() => {
    session?.collab.awareness.setLocalStateField('focus', selectedId);
  }, [session, selectedId]);

  useEffect(() => {
    const next = pending.current;

    if (next && !dragging) {
      pending.current = null;
      getPuck().dispatch({
        type: 'setData',
        data: next,
        recordHistory: false,
      });
    }
  }, [dragging, getPuck]);

  useEffect(() => {
    if (remoteSaves) {
      onRemoteSave?.();
    }
  }, [remoteSaves, onRemoteSave]);

  const collab = useMemo(
    () => (session ? { ...session.collab, unavailable } : null),
    [session, unavailable]
  );
  const puck = useMemo(
    () => (session ? { ...session.puck, remoteSaves } : null),
    [session, remoteSaves]
  );

  return (
    <CollabContext.Provider value={collab}>
      <PuckCollabContext.Provider value={puck}>
        {children}
      </PuckCollabContext.Provider>
    </CollabContext.Provider>
  );
};

export const PeerOutlines = ({
  children,
  document: frameDocument,
}: {
  children: ReactNode;
  document?: Document;
}) => {
  const peers = usePeers();
  const css = peerOutlineCss(peers, peerColor);

  useEffect(() => {
    if (!frameDocument || !css) {
      return;
    }

    const style = frameDocument.createElement('style');

    style.dataset['puckPeers'] = '';
    style.textContent = css;
    frameDocument.head.append(style);

    return () => style.remove();
  }, [frameDocument, css]);

  return <>{children}</>;
};
