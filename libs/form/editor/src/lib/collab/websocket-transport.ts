import { readSessionToken } from '@wepublish/authentication/website/session';
import { EditorAuthTokenStorageKey, getSettings } from '@wepublish/editor/api';
import * as encoding from 'lib0/encoding';
import { encodeAwarenessUpdate } from 'y-protocols/awareness';
import { messageAwareness, WebsocketProvider } from 'y-websocket';
import type { CollabTransport } from './collab-context';

export const COLLAB_PROTOCOL = 'wepublish-collab';

const AWARENESS_INTERVAL = 50;

const sessionToken = () => readSessionToken(EditorAuthTokenStorageKey);

type AwarenessChanges = {
  added: number[];
  updated: number[];
  removed: number[];
};

export const websocketTransport: CollabTransport = (
  room,
  doc,
  onUnavailable
) => {
  const url = getSettings().collabURL;

  if (!url || !sessionToken()) {
    return null;
  }

  class SessionWebSocket extends WebSocket {
    constructor(target: string | URL) {
      super(target, [COLLAB_PROTOCOL, sessionToken() ?? '']);
    }
  }

  const provider = new WebsocketProvider(`${url}/v1`, 'collab', doc, {
    params: { room },
    WebSocketPolyfill: SessionWebSocket,
    disableBc: true,
  });
  const awareness = provider.awareness;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;

  const send = () => {
    const ws = provider.ws;

    if (provider.wsconnected && ws !== null && ws.readyState === ws.OPEN) {
      const encoder = encoding.createEncoder();

      encoding.writeVarUint(encoder, messageAwareness);
      encoding.writeVarUint8Array(
        encoder,
        encodeAwarenessUpdate(awareness, [awareness.clientID])
      );
      ws.send(encoding.toUint8Array(encoder));
    }
  };

  const flush = () => {
    if (pending) {
      pending = false;
      send();
      timer = setTimeout(flush, AWARENESS_INTERVAL);
    } else {
      timer = undefined;
    }
  };

  const onAwareness = ({ added, updated, removed }: AwarenessChanges) => {
    if (![...added, ...updated, ...removed].includes(awareness.clientID)) {
      return;
    }

    if (timer === undefined) {
      send();
      timer = setTimeout(flush, AWARENESS_INTERVAL);
    } else {
      pending = true;
    }
  };

  awareness.off('update', provider._awarenessUpdateHandler);
  awareness.on('update', onAwareness);
  provider.on('closed', onUnavailable);

  const synced = new Promise<void>(resolve =>
    provider.on('sync', (state: boolean) => {
      if (state) {
        resolve();
      }
    })
  );

  return {
    awareness,
    synced,
    destroy: () => {
      clearTimeout(timer);
      awareness.off('update', onAwareness);
      provider.destroy();
    },
  };
};
