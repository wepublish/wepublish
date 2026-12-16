import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NodeAdapter } from '@nestjs/platform-node';
import { AddressInfo } from 'net';
import { WebsocketProvider } from 'y-websocket';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { websocketTransport } from '@wepublish/form/editor';
import { CollaborationModule } from './collaboration.module';
import { CollabWsAdapter } from './collab-ws-adapter';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';
import { CollabGatewayLimits } from './collab.gateway';
import { MessageType } from './collab-rooms.service';

const TOKEN = 'session-token';
const TENANTS = ['test', 'other', 'third', 'fourth', 'fifth'];

const settings = vi.hoisted(() => ({ collabURL: '' }));
const editorSession = vi.hoisted(() => ({ token: null as string | null }));

vi.mock('@wepublish/authentication/website/session', () => ({
  readSessionToken: (key: string) =>
    key === 'auth.editor-token' ? editorSession.token : null,
}));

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
    path = '/test/v1/collab'
  ) => {
    const socket = new WebSocket(
      `${base}${path}?room=${encodeURIComponent(room)}`,
      protocols
    );
    socket.binaryType = 'arraybuffer';
    sockets.push(socket);
    return socket;
  };

  const provider = (doc = new Y.Doc(), room = 'tag:abc', tenant = 'test') => {
    const result = new WebsocketProvider(
      `${base}/${tenant}/v1`,
      'collab',
      doc,
      {
        params: { room },
        protocols: [COLLAB_PROTOCOL, TOKEN],
        disableBc: true,
      }
    );
    providers.push(result);
    return result;
  };

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_URL', 'http://{tenant}.api.test');
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => editor());

    const moduleRef = await Test.createTestingModule({
      imports: [CollaborationModule],
    }).compile();
    app = moduleRef.createNestApplication(new NodeAdapter(), { logger: false });
    app.useWebSocketAdapter(
      new CollabWsAdapter(app, { messageParser: () => undefined })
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
    settings.collabURL = `${base}/test`;
    editorSession.token = TOKEN;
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
      (_, i) =>
        open(undefined, undefined, `/${TENANTS[i % TENANTS.length]}/v1/collab`)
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

  it.each([
    '/v1/collab',
    '/test/v1/collab/x',
    '/a/b/v1/collab',
    '/test//v1/collab',
    '/test',
  ])('closes %s with 4404 without asking any API', async path => {
    expect(
      await closeCode(open('tag:abc', [COLLAB_PROTOCOL, TOKEN], path))
    ).toBe(CloseCode.NotFound);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops y-websocket from retrying a URL without a tenant', async () => {
    const p = new WebsocketProvider(`${base}/v1`, 'collab', new Y.Doc(), {
      params: { room: 'tag:abc' },
      protocols: [COLLAB_PROTOCOL, TOKEN],
      disableBc: true,
    });
    providers.push(p);
    const terminal = vi.fn();
    p.on('closed', terminal);
    await waitFor(() => terminal.mock.calls.length > 0);

    expect(terminal.mock.calls[0][0].code).toBe(CloseCode.NotFound);
    expect(p.shouldConnect).toBe(false);
  });

  it.each(['TEST', '%74est', '-x', 'a.b'])(
    'closes the tenant %s that is no slug with 4404 without asking any API',
    async tenant => {
      expect(
        await closeCode(open(undefined, undefined, `/${tenant}/v1/collab`))
      ).toBe(CloseCode.NotFound);
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it('closes a tenant whose API answers 404 with 4404', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 404 }));

    expect(await closeCode(open(undefined, undefined, '/nope/v1/collab'))).toBe(
      CloseCode.NotFound
    );
    expect(fetchMock.mock.calls[0][0]).toBe('http://nope.api.test/v1');
  });

  it('stops y-websocket from retrying a tenant whose API does not exist', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 404 }));
    const p = provider(new Y.Doc(), 'tag:abc', 'nope');
    const closes = vi.fn();
    const terminal = vi.fn();
    p.on('connection-close', closes);
    p.on('closed', terminal);
    await waitFor(() => terminal.mock.calls.length > 0);
    await new Promise(resolve => setTimeout(resolve, 200));

    expect(terminal.mock.calls[0][0].code).toBe(CloseCode.NotFound);
    expect(p.shouldConnect).toBe(false);
    expect(closes).toHaveBeenCalledTimes(1);
  });

  it('asks the API of the tenant in the path', async () => {
    const socket = open(undefined, undefined, '/other/v1/collab');
    await new Promise(resolve => socket.addEventListener('open', resolve));
    await waitFor(() => fetchMock.mock.calls.length > 0);

    expect(fetchMock.mock.calls[0][0]).toBe('http://other.api.test/v1');
  });

  it('keeps the same room in two tenants apart', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = provider(docA, 'tag:abc', 'test');
    const b = provider(docB, 'tag:abc', 'other');
    const c = provider(new Y.Doc(), 'tag:abc', 'test');
    await waitFor(() => a.synced && b.synced && c.synced);

    docA.getMap('draft').set('title', '"mine"');
    a.awareness.setLocalStateField('focus', 'title');
    await waitFor(() => c.awareness.getStates().size > 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(docB.getMap('draft').get('title')).toBeUndefined();
    expect(
      [...b.awareness.getStates().keys()].filter(
        id => id !== b.awareness.clientID
      )
    ).toEqual([]);
  });

  it('asks clients of a busy tenant to come back later while others still sync', async () => {
    fetchMock.mockImplementation(pendingForever);
    const waiting = Array.from(
      { length: CollabGatewayLimits.pendingAdmissionsPerTenant },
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
        fetchMock.mock.calls.length ===
        CollabGatewayLimits.pendingAdmissionsPerTenant
    );

    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);

    fetchMock.mockImplementation(async () => editor());
    const other = provider(new Y.Doc(), 'tag:abc', 'other');
    await waitFor(() => other.synced);
  });

  it('admits a busy tenant again once its pending admissions settle', async () => {
    const settle: Array<(response: Response) => void> = [];
    fetchMock.mockImplementation(
      () => new Promise<Response>(resolve => settle.push(resolve))
    );
    const waiting = Array.from(
      { length: CollabGatewayLimits.pendingAdmissionsPerTenant },
      () => open()
    );
    const refused = waiting.map(closeCode);
    await waitFor(
      () => settle.length === CollabGatewayLimits.pendingAdmissionsPerTenant
    );
    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);

    settle.forEach(resolve => resolve(forbidden()));
    await Promise.all(refused);
    fetchMock.mockImplementation(async () => editor());
    const again = provider(new Y.Doc(), 'tag:abc', 'test');

    await waitFor(() => again.synced);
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

  it.each([
    ['a 404', async () => new Response('', { status: 404 })],
    [
      'an unknown host',
      async () => {
        throw new TypeError('fetch failed', {
          cause: Object.assign(
            new Error('getaddrinfo ENOTFOUND test.api.test'),
            { code: 'ENOTFOUND' }
          ),
        });
      },
    ],
  ])('keeps the socket open when the recheck gets %s', async (_, reply) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const socket = open();
    await waitFor(() => fetchMock.mock.calls.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    fetchMock.mockImplementation(reply);
    await vi.advanceTimersByTimeAsync(60_000);
    await waitFor(() => fetchMock.mock.calls.length === 2);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it('rechecks the session with the API of the tenant', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    open(undefined, undefined, '/other/v1/collab');
    await waitFor(() => fetchMock.mock.calls.length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    await vi.advanceTimersByTimeAsync(60_000);
    await waitFor(() => fetchMock.mock.calls.length === 2);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://other.api.test/v1',
      'http://other.api.test/v1',
    ]);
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
