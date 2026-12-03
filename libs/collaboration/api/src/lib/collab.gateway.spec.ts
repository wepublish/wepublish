import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NodeAdapter } from '@nestjs/platform-node';
import { WsAdapter } from '@nestjs/platform-ws';
import { AddressInfo } from 'net';
import { WebsocketProvider } from 'y-websocket';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { LocalStorageKey } from '@wepublish/editor/api';
import { websocketTransport } from '@wepublish/form/editor';
import { CollaborationModule } from './collaboration.module';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';
import { CollabGatewayLimits } from './collab.gateway';
import { MessageType } from './collab-rooms.service';

const TOKEN = 'session-token';

const settings = vi.hoisted(() => ({ collabURL: '' }));

vi.mock('@wepublish/editor/api', async importActual => ({
  ...(await importActual<typeof import('@wepublish/editor/api')>()),
  getSettings: () => settings,
}));

const update = (doc: Y.Doc) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MessageType.Sync);
  syncProtocol.writeUpdate(encoder, Y.encodeStateAsUpdate(doc));
  return encoding.toUint8Array(encoder);
};

const pendingForever = () => new Promise<Response>(() => undefined);

const answer = (body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' },
  });

const editor = (id = 'user-a', expiresAt: string | null = null) =>
  answer({
    data: {
      me: {
        id,
        firstName: id,
        name: 'Tester',
        email: `${id}@example.com`,
        permissions: ['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG'],
      },
      currentSession: { expiresAt },
    },
  });

const forbidden = () =>
  answer({
    errors: [
      { message: 'Forbidden resource', extensions: { code: 'FORBIDDEN' } },
    ],
    data: null,
  });

const waitFor = async (check: () => boolean, timeout = 3000) => {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) {
      throw new Error('timed out');
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
};

const closeCode = (socket: WebSocket) =>
  new Promise<number>(resolve => {
    socket.addEventListener('close', event => resolve(event.code));
  });

describe('CollabGateway', () => {
  const fetchMock = vi.fn();
  let app: INestApplication;
  let base: string;
  const providers: WebsocketProvider[] = [];
  const sockets: WebSocket[] = [];

  const open = (
    room = 'tag:abc',
    protocols: string[] = [COLLAB_PROTOCOL, TOKEN],
    path = '/v1/collab'
  ) => {
    const socket = new WebSocket(
      `${base}${path}?room=${encodeURIComponent(room)}`,
      protocols
    );
    socket.binaryType = 'arraybuffer';
    sockets.push(socket);
    return socket;
  };

  const provider = (doc = new Y.Doc(), room = 'tag:abc') => {
    const result = new WebsocketProvider(`${base}/v1`, 'collab', doc, {
      params: { room },
      protocols: [COLLAB_PROTOCOL, TOKEN],
      disableBc: true,
    });
    providers.push(result);
    return result;
  };

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_URL', 'http://api.test');
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => editor());

    const moduleRef = await Test.createTestingModule({
      imports: [CollaborationModule],
    }).compile();
    app = moduleRef.createNestApplication(new NodeAdapter(), { logger: false });
    app.useWebSocketAdapter(
      new WsAdapter(app, { messageParser: () => undefined })
    );
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `ws://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    providers.splice(0).forEach(p => p.destroy());
    sockets.splice(0).forEach(s => s.close());
    await app.close();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('syncs two editors through y-websocket and stamps their presence', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = provider(docA);
    fetchMock.mockImplementationOnce(async () => editor('user-a'));
    await waitFor(() => a.synced);
    fetchMock.mockImplementationOnce(async () => editor('user-b'));
    const b = provider(docB);
    await waitFor(() => b.synced);

    docA.getMap('draft').set('title', '"hello"');
    await waitFor(() => docB.getMap('draft').get('title') === '"hello"');

    a.awareness.setLocalStateField('focus', 'title');
    await waitFor(() =>
      [...b.awareness.getStates().values()].some(
        state => state?.['focus'] === 'title'
      )
    );

    const states = [...b.awareness.getStates().values()];
    expect(states).toContainEqual({
      user: { id: 'user-a', name: 'user-a Tester' },
      focus: 'title',
    });
  });

  it('sends the token to the API as a bearer token', async () => {
    const socket = open();
    await new Promise(resolve => socket.addEventListener('open', resolve));
    await waitFor(() => fetchMock.mock.calls.length > 0);

    expect(socket.protocol).toBe(COLLAB_PROTOCOL);
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe(
      `Bearer ${TOKEN}`
    );
  });

  it('replays frames sent before authentication finished', async () => {
    let release!: () => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          release = () => resolve(editor());
        })
    );
    const early = new Y.Doc();
    early.getMap('draft').set('title', '"early"');
    const socket = open();
    await new Promise(resolve => socket.addEventListener('open', resolve));
    socket.send(update(early));
    await new Promise(resolve => setTimeout(resolve, 50));
    release();

    const docB = new Y.Doc();
    const b = provider(docB);
    await waitFor(() => b.synced);
    await waitFor(() => docB.getMap('draft').get('title') === '"early"');
  });

  it('connects the editor transport to the collab server', async () => {
    settings.collabURL = base;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) =>
        key === LocalStorageKey.SessionToken ? TOKEN : null,
    });
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = websocketTransport('tag:abc', docA, vi.fn());
    const b = websocketTransport('tag:abc', docB, vi.fn());

    try {
      docA.getMap('draft').set('title', '"shared"');

      await waitFor(() => docB.getMap('draft').get('title') === '"shared"');
      expect(fetchMock.mock.calls[0][1].headers.authorization).toBe(
        `Bearer ${TOKEN}`
      );
    } finally {
      a?.destroy();
      b?.destroy();
    }
  });

  it('closes a socket buffering too many bytes before admission with 4429', async () => {
    fetchMock.mockImplementation(pendingForever);
    const socket = open();
    const closed = closeCode(socket);
    await new Promise(resolve => socket.addEventListener('open', resolve));
    const chunk = new Uint8Array(CollabGatewayLimits.pendingBytes / 2);

    for (let i = 0; i < 3; i++) {
      socket.send(chunk);
    }

    expect(await closed).toBe(CloseCode.TooMany);
  });

  it('asks clients to come back later while too many admissions are pending', async () => {
    fetchMock.mockImplementation(pendingForever);
    const waiting = Array.from(
      { length: CollabGatewayLimits.pendingAdmissions },
      () => open()
    );
    await Promise.all(
      waiting.map(
        socket =>
          new Promise(resolve => socket.addEventListener('open', resolve))
      )
    );
    await waitFor(
      () =>
        fetchMock.mock.calls.length === CollabGatewayLimits.pendingAdmissions
    );

    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);
    expect(fetchMock).toHaveBeenCalledTimes(
      CollabGatewayLimits.pendingAdmissions
    );
  });

  it('closes a document update larger than the document limit with 4413', async () => {
    const socket = open();
    const closed = closeCode(socket);
    await new Promise(resolve => socket.addEventListener('open', resolve));
    await waitFor(() => fetchMock.mock.calls.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));
    const huge = new Y.Doc();
    huge.getMap('draft').set('title', 'x'.repeat(5 * 1024 * 1024));

    socket.send(update(huge));

    expect(await closed).toBe(CloseCode.TooLarge);
  });

  it('closes an invalid session with 4401', async () => {
    fetchMock.mockImplementation(async () => forbidden());

    expect(await closeCode(open())).toBe(CloseCode.Unauthorized);
  });

  it('closes without a token with 4401', async () => {
    expect(await closeCode(open('tag:abc', [COLLAB_PROTOCOL]))).toBe(
      CloseCode.Unauthorized
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes an unknown resource with 4404', async () => {
    expect(await closeCode(open('nope:abc'))).toBe(CloseCode.NotFound);
  });

  it('closes with 1011 when the API is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    expect(await closeCode(open())).toBe(CloseCode.InternalError);
  });

  it('refuses upgrades on other paths', async () => {
    const socket = open('tag:abc', [COLLAB_PROTOCOL, TOKEN], '/v1/collab/x');
    const opened = await new Promise<boolean>(resolve => {
      socket.addEventListener('open', () => resolve(true));
      socket.addEventListener('error', () => resolve(false));
    });

    expect(opened).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('closes when the session expires', async () => {
    fetchMock.mockImplementation(async () =>
      editor('user-a', new Date(Date.now() + 300).toISOString())
    );

    expect(await closeCode(open())).toBe(CloseCode.Unauthorized);
  });

  it('rechecks the session every minute', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const socket = open();
    const closed = closeCode(socket);
    await waitFor(() => fetchMock.mock.calls.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    fetchMock.mockImplementation(async () => {
      throw new TypeError('fetch failed');
    });
    await vi.advanceTimersByTimeAsync(60_000);
    await waitFor(() => fetchMock.mock.calls.length === 2);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(socket.readyState).toBe(WebSocket.OPEN);

    fetchMock.mockImplementation(async () =>
      answer({
        data: {
          me: {
            id: 'user-a',
            firstName: null,
            name: 'A',
            email: 'a@example.com',
            permissions: ['CAN_LOGIN_EDITOR'],
          },
          currentSession: { expiresAt: null },
        },
      })
    );
    await vi.advanceTimersByTimeAsync(60_000);

    expect(await closed).toBe(CloseCode.Forbidden);
  });

  it('closes a revoked session on recheck with 4401', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const socket = open();
    const closed = closeCode(socket);
    await waitFor(() => fetchMock.mock.calls.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    fetchMock.mockImplementation(async () => forbidden());
    await vi.advanceTimersByTimeAsync(60_000);

    expect(await closed).toBe(CloseCode.Unauthorized);
  });

  it('keeps a socket that answers pings open', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const socket = open();
    await waitFor(() => fetchMock.mock.calls.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(30_000);
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it('closes while sockets are still open', async () => {
    const a = provider();
    await waitFor(() => a.synced);

    await expect(app.close()).resolves.toBeUndefined();
  });
});
