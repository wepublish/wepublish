import { CombinedGraphQLErrors } from '@apollo/client';
import {
  CollabRoomKeyDocument,
  CreateCollabTicketDocument,
  getApiClientV2,
  getSettings,
  LocalStorageKey,
  reportCollabConnection,
} from '@wepublish/editor/api';
import {
  COLLAB_FRAME_BYTES,
  COLLAB_PROTOCOL,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import * as encoding from 'lib0/encoding';
import { Awareness } from 'y-protocols/awareness';
import type { CollabUser } from './attribution';
import type { CollabTransport } from './collab-context';
import { roomCipher } from './room-cipher';
import { createRoomRelay, type RoomRelay } from './room-relay';

export { COLLAB_PROTOCOL };

const TICKET_INTERVAL = 60_000;
const RETRY_MIN = 100;
const RETRY_MAX = 2500;
const TOO_LARGE = 4413;

const sessionToken = () => localStorage.getItem(LocalStorageKey.SessionToken);

const isTerminal = (code: number) => code >= 4400 && code < 4500;

const ticketUser = (ticket: string): CollabUser | undefined => {
  try {
    const encoded = ticket.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims: unknown = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
      )
    );

    if (
      typeof claims === 'object' &&
      claims !== null &&
      'sub' in claims &&
      'name' in claims &&
      typeof claims.sub === 'string' &&
      typeof claims.name === 'string'
    ) {
      return { id: claims.sub, name: claims.name };
    }
  } catch {
    return undefined;
  }

  return undefined;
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

  const awareness = new Awareness(doc);
  const owner = {};
  let ticket = '';
  let relay: RoomRelay | undefined;
  let socket: WebSocket | undefined;
  let refreshing: Promise<void> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let stopped = false;
  let lastSuccessAt: Date | undefined;
  let markSynced!: () => void;
  const synced = new Promise<void>(resolve => {
    markSynced = resolve;
  });

  const stop = () => {
    stopped = true;
    clearInterval(renewal);
    clearTimeout(retry);
    relay?.destroy();
    socket?.close(1000);
    socket = undefined;
  };

  const giveUp = (cause?: number) => {
    if (stopped) {
      return;
    }

    stop();

    if (cause !== undefined) {
      reportCollabConnection(owner, { state: 'failing', cause, lastSuccessAt });
    }

    onUnavailable();
  };

  const send = (data: Uint8Array<ArrayBuffer>) => {
    if (data.byteLength > COLLAB_FRAME_BYTES) {
      return giveUp(TOO_LARGE);
    }

    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(data);
    }
  };

  const connect = () => {
    retry = undefined;

    if (stopped || !relay) {
      return;
    }

    const ws = new WebSocket(
      `${url}/v1/collab?room=${encodeURIComponent(room)}`,
      [COLLAB_PROTOCOL, ticket]
    );
    ws.binaryType = 'arraybuffer';
    ws.onmessage = ({ data }: MessageEvent<ArrayBuffer>) =>
      relay?.receive(new Uint8Array(data));
    ws.onclose = ({ code }: CloseEvent) => {
      if (socket !== ws) {
        return;
      }

      socket = undefined;
      relay?.disconnected();

      if (stopped) {
        return;
      }

      if (isTerminal(code)) {
        return giveUp(code);
      }

      if (code === COLLAB_TICKET_EXPIRED) {
        return void refresh().then(reconnect);
      }

      reportCollabConnection(owner, {
        state: 'failing',
        cause: code,
        lastSuccessAt,
      });
      reconnect();
    };
    socket = ws;
  };

  const reconnect = () => {
    if (stopped || retry !== undefined || socket !== undefined) {
      return;
    }

    retry = setTimeout(
      connect,
      Math.min(RETRY_MIN * 2 ** failures++, RETRY_MAX)
    );
  };

  const onSynced = () => {
    failures = 0;
    lastSuccessAt = new Date();
    reportCollabConnection(owner, { state: 'connected', lastSuccessAt });
    markSynced();
  };

  const start = async (next: string) => {
    const self = ticketUser(next);
    const { data } = await getApiClientV2().query({
      query: CollabRoomKeyDocument,
      variables: { room },
      fetchPolicy: 'no-cache',
    });
    const key = data?.collabRoomKey;

    if (!self || !key) {
      throw new Error('Collaboration needs a readable ticket and a room key');
    }

    const cipher = await roomCipher(key, self.id);

    if (!stopped) {
      relay = createRoomRelay({ doc, awareness, cipher, send, onSynced });
      connect();
    }
  };

  const refresh = () =>
    (refreshing ??= getApiClientV2()
      .mutate({ mutation: CreateCollabTicketDocument, variables: { room } })
      .then(async ({ data }) => {
        const next = data?.createCollabTicket;

        if (stopped || !next) {
          return;
        }

        ticket = next;

        if (!relay) {
          return start(next);
        }

        if (socket?.readyState === WebSocket.OPEN) {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, COLLAB_TICKET_MESSAGE);
          encoding.writeVarString(encoder, ticket);
          socket.send(encoding.toUint8Array(encoder));
        }
      })
      .catch((error: unknown) => {
        if (!relay || CombinedGraphQLErrors.is(error)) {
          giveUp();
        }
      })
      .finally(() => {
        refreshing = undefined;
      }));

  const renewal = setInterval(() => void refresh(), TICKET_INTERVAL);

  void refresh();

  return {
    awareness,
    synced,
    self: () => ticketUser(ticket),
    destroy: () => {
      stop();
      reportCollabConnection(owner, undefined);
      awareness.destroy();
    },
  };
};
