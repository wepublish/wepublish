import type {
  CollabConnection,
  CollabConnectionCause,
} from '@wepublish/editor/api';
import {
  COLLAB_ONLINE_MESSAGE,
  COLLAB_ONLINE_ROOM,
  COLLAB_PROTOCOL,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';

const RENEW_EVERY = 60_000;
const LEAVE_HIDDEN_AFTER = 60_000;
const IDLE_AFTER = 5 * 60_000;
const REPORT_AT_MOST_EVERY = 10_000;
const MAX_BACKOFF = 60_000;
const INPUT_EVENTS = ['pointerdown', 'keydown'] as const;

export type OnlinePerson = {
  id: string;
  name: string;
  image?: string;
  area: string;
  active: boolean;
};

export type OnlineSnapshot = {
  connection: CollabConnection;
  self?: string;
  people: OnlinePerson[];
};

type News = { self?: string; people: OnlinePerson[]; gone: string[] };

const isTerminal = (code: number) => code >= 4400 && code < 4500;

export function connectOnline(
  url: string,
  getTicket: () => Promise<string | undefined>,
  onChange: (snapshot: OnlineSnapshot) => void
) {
  const people = new Map<string, OnlinePerson>();
  let self: string | undefined;
  let connection: CollabConnection = { state: 'connecting' };
  let lastSuccessAt: Date | undefined;
  let socket: WebSocket | undefined;
  let connecting = false;
  let destroyed = false;
  let attempts = 0;
  let area = '';
  let lastInputAt = Date.now();
  let reported = '';
  let reportedAt = -Infinity;
  let reportTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let hiddenTimer: ReturnType<typeof setTimeout> | undefined;

  const emit = () =>
    onChange({ connection, self, people: [...people.values()] });

  const fail = (cause: CollabConnectionCause) => {
    connection = { state: 'failing', cause, lastSuccessAt };
    emit();
  };

  const isOpen = () => socket?.readyState === WebSocket.OPEN;

  const send = (type: number, write: (encoder: encoding.Encoder) => void) => {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, type);
    write(encoder);
    socket?.send(encoding.toUint8Array(encoder));
  };

  const isActive = () =>
    document.visibilityState !== 'hidden' &&
    Date.now() - lastInputAt < IDLE_AFTER;

  const report = () => {
    const active = isActive();
    const next = `${area}|${active}`;

    if (!isOpen() || next === reported) {
      return;
    }

    const wait = reportedAt + REPORT_AT_MOST_EVERY - Date.now();

    if (wait > 0) {
      reportTimer ??= setTimeout(() => {
        reportTimer = undefined;
        report();
      }, wait);
      return;
    }

    reported = next;
    reportedAt = Date.now();
    send(COLLAB_ONLINE_MESSAGE, encoder => {
      encoding.writeVarString(encoder, area);
      encoding.writeVarUint(encoder, active ? 1 : 0);
    });
  };

  const retry = () => {
    attempts += 1;
    const delay = Math.min(1000 * 2 ** attempts, MAX_BACKOFF);

    retryTimer = setTimeout(
      () => void connect(),
      delay * (0.5 + Math.random() / 2)
    );
  };

  const receive = (data: ArrayBuffer) => {
    const decoder = decoding.createDecoder(new Uint8Array(data));

    if (decoding.readVarUint(decoder) !== COLLAB_ONLINE_MESSAGE) {
      return;
    }

    const news = JSON.parse(decoding.readVarString(decoder)) as News;

    if (news.self) {
      self = news.self;
      people.clear();
    }

    news.people.forEach(person => people.set(person.id, person));
    news.gone.forEach(id => people.delete(id));
    attempts = 0;
    lastSuccessAt = new Date();
    connection = { state: 'connected', lastSuccessAt };
    emit();
  };

  async function connect() {
    clearTimeout(retryTimer);

    if (
      destroyed ||
      connecting ||
      socket ||
      document.visibilityState === 'hidden'
    ) {
      return;
    }

    connecting = true;
    const ticket = await getTicket().catch(() => undefined);
    connecting = false;

    if (destroyed) {
      return;
    }

    if (!ticket) {
      fail('ticket');
      return retry();
    }

    const ws = new WebSocket(`${url}/v1/collab?room=${COLLAB_ONLINE_ROOM}`, [
      COLLAB_PROTOCOL,
      ticket,
    ]);

    ws.binaryType = 'arraybuffer';
    socket = ws;
    ws.onopen = () => {
      reported = '';
      reportedAt = -Infinity;
      report();
    };
    ws.onmessage = event => receive(event.data as ArrayBuffer);
    ws.onclose = event => {
      if (socket !== ws) {
        return;
      }

      socket = undefined;

      if (event.code === COLLAB_TICKET_EXPIRED) {
        return void connect();
      }

      fail(event.code);

      if (!isTerminal(event.code)) {
        retry();
      }
    };
  }

  const leave = () => {
    const ws = socket;

    socket = undefined;
    ws?.close(1000);
  };

  const renewal = setInterval(async () => {
    if (!isOpen()) {
      return;
    }

    const ticket = await getTicket().catch(() => undefined);

    if (ticket && isOpen()) {
      send(COLLAB_TICKET_MESSAGE, encoder =>
        encoding.writeVarString(encoder, ticket)
      );
    }
  }, RENEW_EVERY);

  const idleCheck = setInterval(report, IDLE_AFTER / 5);

  const onInput = () => {
    const wasActive = isActive();

    lastInputAt = Date.now();

    if (!wasActive) {
      report();
    }
  };

  const onVisibility = () => {
    clearTimeout(hiddenTimer);

    if (document.visibilityState === 'hidden') {
      hiddenTimer = setTimeout(leave, LEAVE_HIDDEN_AFTER);
      return report();
    }

    lastInputAt = Date.now();

    if (socket) {
      return report();
    }

    attempts = 0;
    void connect();
  };

  INPUT_EVENTS.forEach(type =>
    document.addEventListener(type, onInput, { capture: true, passive: true })
  );
  document.addEventListener('visibilitychange', onVisibility);
  void connect();

  return {
    setArea(next: string) {
      area = next;
      report();
    },
    destroy() {
      destroyed = true;
      clearInterval(renewal);
      clearInterval(idleCheck);
      clearTimeout(reportTimer);
      clearTimeout(retryTimer);
      clearTimeout(hiddenTimer);
      INPUT_EVENTS.forEach(type =>
        document.removeEventListener(type, onInput, { capture: true })
      );
      document.removeEventListener('visibilitychange', onVisibility);
      leave();
    },
  };
}
