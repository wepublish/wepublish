import { CombinedGraphQLErrors } from '@apollo/client';
import {
  CreateCollabTicketDocument,
  getApiClientV2,
  getSettings,
  LocalStorageKey,
  reportCollabConnection,
} from '@wepublish/editor/api';
import {
  COLLAB_PROTOCOL,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import * as encoding from 'lib0/encoding';
import { encodeAwarenessUpdate } from 'y-protocols/awareness';
import { messageAwareness, WebsocketProvider } from 'y-websocket';
import type { CollabTransport } from './collab-context';

export { COLLAB_PROTOCOL };

const AWARENESS_INTERVAL = 50;
const TICKET_INTERVAL = 60_000;

const sessionToken = () => localStorage.getItem(LocalStorageKey.SessionToken);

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

  let ticket = '';
  let refreshing: Promise<void> | undefined;
  let stopped = false;
  let lastSuccessAt: Date | undefined;
  const owner = {};
  const failing = (cause?: number) =>
    reportCollabConnection(owner, { state: 'failing', cause, lastSuccessAt });

  class TicketWebSocket extends WebSocket {
    constructor(target: string | URL) {
      super(target, [COLLAB_PROTOCOL, ticket]);
    }
  }

  const provider = new WebsocketProvider(`${url}/v1`, 'collab', doc, {
    params: { room },
    WebSocketPolyfill: TicketWebSocket,
    disableBc: true,
    connect: false,
  });
  const awareness = provider.awareness;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;

  const sendFrame = (
    type: number,
    write: (encoder: encoding.Encoder) => void
  ) => {
    const ws = provider.ws;

    if (provider.wsconnected && ws !== null && ws.readyState === ws.OPEN) {
      const encoder = encoding.createEncoder();

      encoding.writeVarUint(encoder, type);
      write(encoder);
      ws.send(encoding.toUint8Array(encoder));
    }
  };

  const send = () =>
    sendFrame(messageAwareness, encoder =>
      encoding.writeVarUint8Array(
        encoder,
        encodeAwarenessUpdate(awareness, [awareness.clientID])
      )
    );

  const stop = () => {
    stopped = true;
    clearInterval(renewal);
  };

  const refresh = () =>
    (refreshing ??= getApiClientV2()
      .mutate({ mutation: CreateCollabTicketDocument, variables: { room } })
      .then(({ data }) => {
        const next = data?.createCollabTicket;

        if (stopped || !next) {
          return;
        }

        const first = ticket === '';
        ticket = next;

        if (first) {
          provider.connect();
        } else {
          sendFrame(COLLAB_TICKET_MESSAGE, encoder =>
            encoding.writeVarString(encoder, ticket)
          );
        }
      })
      .catch((error: unknown) => {
        if (!stopped && (ticket === '' || CombinedGraphQLErrors.is(error))) {
          stop();
          provider.disconnect();
          onUnavailable();
        }
      })
      .finally(() => {
        refreshing = undefined;
      }));

  const renewal = setInterval(() => void refresh(), TICKET_INTERVAL);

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
  provider.on('closed', (event?: { code: number }) => {
    stop();
    failing(event?.code);
    onUnavailable();
  });
  provider.on('connection-close', event => {
    if (event?.code === COLLAB_TICKET_EXPIRED) {
      void refresh();
    } else if (event) {
      failing(event.code);
    }
  });
  void refresh();

  const synced = new Promise<void>(resolve =>
    provider.on('sync', (state: boolean) => {
      if (state) {
        lastSuccessAt = new Date();
        reportCollabConnection(owner, { state: 'connected', lastSuccessAt });
        resolve();
      }
    })
  );

  return {
    awareness,
    synced,
    destroy: () => {
      stop();
      reportCollabConnection(owner, undefined);
      clearTimeout(timer);
      awareness.off('update', onAwareness);
      provider.destroy();
    },
  };
};
