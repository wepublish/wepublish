import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NodeAdapter } from '@nestjs/platform-node';
import { randomBytes } from 'crypto';
import { AddressInfo, connect as connectTcp, Socket } from 'net';
import { WebsocketProvider } from 'y-websocket';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { websocketTransport } from '@wepublish/form/editor';
import {
  COLLAB_ONLINE_MESSAGE,
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_AUDIENCE,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import {
  exportJWK,
  generateKeyPair,
  type JWK,
  type JWTPayload,
  type KeyLike,
  SignJWT,
} from 'jose';
import { CollaborationModule } from './collaboration.module';
import { CollabWsAdapter } from './collab-ws-adapter';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';
import {
  clientAddress,
  CollabGatewayLimits,
  CollabTimings,
} from './collab.gateway';
import { CollabLimits, CollabRooms, MessageType } from './collab-rooms.service';
import { CollabOnline } from './collab-online.service';

const TENANTS = ['test', 'other', 'third', 'fourth', 'fifth'];
const FORGED = 'not-a-ticket';

const settings = vi.hoisted(() => ({ collabURL: '', ticket: '' }));

vi.mock('@wepublish/editor/api', async importActual => ({
  ...(await importActual<typeof import('@wepublish/editor/api')>()),
  getSettings: () => settings,
  getApiClientV2: () => ({
    mutate: async () => ({ data: { createCollabTicket: settings.ticket } }),
  }),
}));

let key: { privateKey: KeyLike; jwk: JWK };
let TICKET: string;
let TICKET_B: string;
let TICKET_OTHER: string;

const sign = (
  claims: JWTPayload = {},
  expiresAt: string | number = '2m',
  privateKey = key.privateKey
) =>
  new SignJWT({
    room: 'tag:abc',
    name: 'user-a Tester',
    sub: 'user-a',
    tenant: 'test',
    ...claims,
  })
    .setProtectedHeader({ alg: 'EdDSA', kid: 'test' })
    .setAudience(COLLAB_TICKET_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(privateKey);

const inSeconds = (seconds: number) => Math.floor(Date.now() / 1000) + seconds;

const renewal = (ticket: string) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_TICKET_MESSAGE);
  encoding.writeVarString(encoder, ticket);
  return encoding.toUint8Array(encoder);
};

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

const jwks = () => answer({ keys: [key.jwk] });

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

const admitted = (socket: WebSocket) =>
  new Promise(resolve =>
    socket.addEventListener('message', resolve, { once: true })
  );

describe('CollabGateway', () => {
  const fetchMock = vi.fn();
  let app: INestApplication;
  let base: string;
  const providers: WebsocketProvider[] = [];
  const sockets: WebSocket[] = [];

  beforeAll(async () => {
    const { privateKey, publicKey } = await generateKeyPair('EdDSA');
    key = {
      privateKey,
      jwk: { ...(await exportJWK(publicKey)), kid: 'test', alg: 'EdDSA' },
    };
    TICKET = await sign();
    TICKET_B = await sign({ sub: 'user-b', name: 'user-b Tester' });
    TICKET_OTHER = await sign({ tenant: 'other' });
  });

  const open = (
    room = 'tag:abc',
    protocols: string[] = [COLLAB_PROTOCOL, TICKET],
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

  const ignoringClose = (path: string, protocols: string) =>
    new Promise<Socket>((resolve, reject) => {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const socket = connectTcp(port, '127.0.0.1', () =>
        socket.write(
          [
            `GET ${path} HTTP/1.1`,
            'Host: 127.0.0.1',
            'Upgrade: websocket',
            'Connection: Upgrade',
            `Sec-WebSocket-Key: ${randomBytes(16).toString('base64')}`,
            'Sec-WebSocket-Version: 13',
            `Sec-WebSocket-Protocol: ${protocols}`,
            '',
            '',
          ].join('\r\n')
        )
      );
      socket.once('data', () => resolve(socket));
      socket.once('error', reject);
    });

  const goneWithin = (socket: Socket, ms: number) =>
    Promise.race([
      new Promise(resolve => socket.once('close', () => resolve('gone'))),
      new Promise(resolve => setTimeout(() => resolve('still open'), ms)),
    ]);

  const provider = (
    doc = new Y.Doc(),
    room = 'tag:abc',
    tenant = 'test',
    ticket = TICKET
  ) => {
    const result = new WebsocketProvider(
      `${base}/${tenant}/v1`,
      'collab',
      doc,
      {
        params: { room },
        protocols: [COLLAB_PROTOCOL, ticket],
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
    fetchMock.mockImplementation(async () => jwks());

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
    await waitFor(() => a.synced);
    const b = provider(docB, 'tag:abc', 'test', TICKET_B);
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

  it('checks tickets against the keys of the tenant and never sends them anywhere', async () => {
    const socket = open();
    const other = open('tag:abc', [COLLAB_PROTOCOL, TICKET_B]);
    await Promise.all([admitted(socket), admitted(other)]);

    expect(socket.protocol).toBe(COLLAB_PROTOCOL);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://test.api.test/.well-known/jwks.json',
    ]);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(TICKET);
  });

  it('replays frames sent before authentication finished', async () => {
    let release!: () => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          release = () => resolve(jwks());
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
    settings.ticket = TICKET;
    vi.stubGlobal('localStorage', { getItem: () => 'session-token' });
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = websocketTransport('tag:abc', docA, vi.fn());
    const b = websocketTransport('tag:abc', docB, vi.fn());

    try {
      docA.getMap('draft').set('title', '"shared"');

      await waitFor(() => docB.getMap('draft').get('title') === '"shared"');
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

  it('cuts new sockets off at once while too many are not admitted yet', async () => {
    fetchMock.mockImplementation(pendingForever);
    const waiting = Array.from(
      { length: CollabGatewayLimits.unadmittedSockets },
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
        app.get(CollabRooms).unadmitted ===
        CollabGatewayLimits.unadmittedSockets
    );

    expect(await closeCode(open())).toBe(1006);
    expect(fetchMock).toHaveBeenCalledTimes(TENANTS.length);
  });

  it.each([
    ['a socket without a ticket', '/test/v1/collab?room=tag:abc'],
    ['a path without a tenant', '/v1/collab?room=tag:abc'],
  ])(
    'cuts off %s a second after asking it to close, if it does not answer',
    async (_, path) => {
      const socket = await ignoringClose(path, COLLAB_PROTOCOL);

      expect(await goneWithin(socket, CollabTimings.closeGrace + 1500)).toBe(
        'gone'
      );
    }
  );

  it('counts a refused socket as not admitted until it is gone', async () => {
    const lingering = await Promise.all(
      Array.from({ length: CollabGatewayLimits.unadmittedSockets }, () =>
        ignoringClose('/Not_A_Tenant/v1/collab?room=tag:abc', COLLAB_PROTOCOL)
      )
    );

    expect(await closeCode(open())).toBe(1006);

    await Promise.all(
      lingering.map(socket =>
        goneWithin(socket, CollabTimings.closeGrace + 1500)
      )
    );
    const again = provider();

    await waitFor(() => again.synced);
  });

  it('keeps documents and sockets not admitted yet within 192 MiB at worst', () => {
    const heapPerDocumentByte = 64;

    expect(
      heapPerDocumentByte * CollabLimits.totalDocumentBytes +
        CollabGatewayLimits.unadmittedSockets *
          (CollabGatewayLimits.maxPayload + CollabGatewayLimits.pendingBytes)
    ).toBeLessThanOrEqual(192 * 1024 * 1024);
    expect(CollabGatewayLimits.maxPayload).toBeGreaterThan(
      CollabLimits.documentBytes
    );
  });

  it('closes a document update larger than the document limit with 4413', async () => {
    const socket = open();
    const closed = closeCode(socket);
    await admitted(socket);
    const huge = new Y.Doc();
    huge
      .getMap('draft')
      .set('title', 'x'.repeat(CollabLimits.documentBytes + 1024));

    socket.send(update(huge));

    expect(await closed).toBe(CloseCode.TooLarge);
  });

  it.each([
    ['garbage', async () => FORGED],
    [
      'a ticket signed with another key',
      async () => sign({}, '2m', (await generateKeyPair('EdDSA')).privateKey),
    ],
    ['a ticket for another room', async () => sign({ room: 'tag:xyz' })],
  ])('closes %s with 4404, like an unknown tenant', async (_, ticket) => {
    expect(
      await closeCode(open('tag:abc', [COLLAB_PROTOCOL, await ticket()]))
    ).toBe(CloseCode.NotFound);
  });

  it('closes without a ticket with 4404', async () => {
    expect(await closeCode(open('tag:abc', [COLLAB_PROTOCOL]))).toBe(
      CloseCode.NotFound
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  const refuse = async (times: number) => {
    for (let i = 0; i < times; i++) {
      expect(await closeCode(open('tag:abc', [COLLAB_PROTOCOL, FORGED]))).toBe(
        CloseCode.NotFound
      );
    }
  };

  it('turns an address away with 1013 after too many failed admissions, without asking any API', async () => {
    await refuse(CollabGatewayLimits.failedAdmissionsPerAddress);

    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);
    expect(
      await closeCode(open(undefined, undefined, '/other/v1/collab'))
    ).toBe(CloseCode.TryAgainLater);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('counts a failed admission whose client hung up before the answer', async () => {
    await refuse(CollabGatewayLimits.failedAdmissionsPerAddress - 1);
    let release!: () => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          release = () => resolve(jwks());
        })
    );
    const quitter = open(
      'tag:abc',
      [COLLAB_PROTOCOL, FORGED],
      '/other/v1/collab'
    );
    const gone = closeCode(quitter);
    await waitFor(() => fetchMock.mock.calls.length === 2);
    quitter.close();
    await gone;
    release();
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);
  });

  it('does not hold an unreachable API against the address', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    for (let i = 0; i < CollabGatewayLimits.failedAdmissionsPerAddress; i++) {
      expect(await closeCode(open())).toBe(CloseCode.InternalError);
    }

    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => jwks());
    const socket = open();
    await admitted(socket);

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it('does not hold an expired ticket against the address', async () => {
    const expired = await sign({}, inSeconds(-60));

    for (let i = 0; i < CollabGatewayLimits.failedAdmissionsPerAddress; i++) {
      expect(await closeCode(open('tag:abc', [COLLAB_PROTOCOL, expired]))).toBe(
        COLLAB_TICKET_EXPIRED
      );
    }

    const socket = open();
    await admitted(socket);

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it('keeps a bounded number of addresses and counts the rest together', async () => {
    const rooms = app.get(CollabRooms);
    const failures = rooms.addressFailures;
    rooms.addressFailuresSince = Date.now();

    for (let i = 0; failures.size < CollabGatewayLimits.trackedAddresses; i++) {
      failures.set(`192.0.2.${i}`, 1);
    }

    await refuse(CollabGatewayLimits.failedAdmissionsPerAddress);

    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);
    expect(failures.size).toBe(CollabGatewayLimits.trackedAddresses + 1);
  });

  it('lets an address in again once the window has passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    await refuse(CollabGatewayLimits.failedAdmissionsPerAddress);
    vi.setSystemTime(Date.now() + CollabTimings.failureWindow);

    const socket = open('tag:abc', [COLLAB_PROTOCOL, await sign()]);
    await admitted(socket);

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it('hands the online room to the online service instead of a Y.js room', async () => {
    const join = vi.spyOn(app.get(CollabRooms), 'join');
    const leave = vi.spyOn(app.get(CollabOnline), 'leave');
    const socket = open(COLLAB_ONLINE_ROOM, [
      COLLAB_PROTOCOL,
      await sign({ room: COLLAB_ONLINE_ROOM }),
    ]);
    const greeting = (await admitted(socket)) as MessageEvent<ArrayBuffer>;
    const decoder = decoding.createDecoder(new Uint8Array(greeting.data));

    expect(decoding.readVarUint(decoder)).toBe(COLLAB_ONLINE_MESSAGE);
    expect(JSON.parse(decoding.readVarString(decoder))).toMatchObject({
      self: 'user-a',
    });
    expect(join).not.toHaveBeenCalled();

    socket.close();
    await waitFor(() => leave.mock.calls.length === 1);
  });

  it('closes a ticket for another tenant with 4404', async () => {
    expect(
      await closeCode(
        open('tag:abc', [COLLAB_PROTOCOL, TICKET_OTHER], '/test/v1/collab')
      )
    ).toBe(CloseCode.NotFound);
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
      await closeCode(open('tag:abc', [COLLAB_PROTOCOL, TICKET], path))
    ).toBe(CloseCode.NotFound);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stops y-websocket from retrying a URL without a tenant', async () => {
    const p = new WebsocketProvider(`${base}/v1`, 'collab', new Y.Doc(), {
      params: { room: 'tag:abc' },
      protocols: [COLLAB_PROTOCOL, TICKET],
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
    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://nope.api.test/.well-known/jwks.json'
    );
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

  it('reads the keys of the tenant in the path', async () => {
    await admitted(
      open(undefined, [COLLAB_PROTOCOL, TICKET_OTHER], '/other/v1/collab')
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://other.api.test/.well-known/jwks.json'
    );
  });

  it('keeps the same room in two tenants apart', async () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = provider(docA, 'tag:abc', 'test');
    const b = provider(docB, 'tag:abc', 'other', TICKET_OTHER);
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
        app.get(CollabRooms).tenantAdmissions.get('test') ===
        CollabGatewayLimits.pendingAdmissionsPerTenant
    );

    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);

    fetchMock.mockImplementation(async () => jwks());
    const other = provider(new Y.Doc(), 'tag:abc', 'other', TICKET_OTHER);
    await waitFor(() => other.synced);
  });

  it('admits a busy tenant again once its pending admissions settle', async () => {
    let release!: () => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          release = () => resolve(jwks());
        })
    );
    const waiting = Array.from(
      { length: CollabGatewayLimits.pendingAdmissionsPerTenant },
      () => open('tag:abc', [COLLAB_PROTOCOL, FORGED])
    );
    const refused = waiting.map(closeCode);
    await waitFor(
      () =>
        app.get(CollabRooms).tenantAdmissions.get('test') ===
        CollabGatewayLimits.pendingAdmissionsPerTenant
    );
    expect(await closeCode(open())).toBe(CloseCode.TryAgainLater);

    release();
    await Promise.all(refused);
    const again = provider(new Y.Doc(), 'tag:abc', 'test');

    await waitFor(() => again.synced);
  });

  it('closes with 4000 once the ticket expires, so the editor fetches a new one', async () => {
    const socket = open('tag:abc', [
      COLLAB_PROTOCOL,
      await sign({}, inSeconds(-1)),
    ]);

    expect(await closeCode(socket)).toBe(COLLAB_TICKET_EXPIRED);
  });

  it('keeps a socket open past its first ticket once it sends the next one', async () => {
    const expiresAt = inSeconds(2);
    const socket = open('tag:abc', [
      COLLAB_PROTOCOL,
      await sign({}, expiresAt),
    ]);
    await admitted(socket);

    socket.send(renewal(TICKET));
    await waitFor(() => Date.now() > expiresAt * 1000 + 300, 4000);

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it.each([
    ['another user', () => TICKET_B],
    ['another room', () => sign({ room: 'tag:xyz' })],
    ['garbage', () => FORGED],
  ])(
    'closes a socket that renews with a ticket for %s with 4401',
    async (_, next) => {
      const socket = open();
      const closed = closeCode(socket);
      await admitted(socket);

      socket.send(renewal(await next()));

      expect(await closed).toBe(CloseCode.Unauthorized);
    }
  );

  it('closes a socket that renews with an expired ticket with 4000', async () => {
    const socket = open();
    const closed = closeCode(socket);
    await admitted(socket);

    socket.send(renewal(await sign({}, inSeconds(-60))));

    expect(await closed).toBe(COLLAB_TICKET_EXPIRED);
  });

  it('keeps a socket that answers pings open', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const socket = open();
    await admitted(socket);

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

describe('clientAddress', () => {
  const request = (
    headers: Record<string, string>,
    remoteAddress = '10.0.0.1'
  ) =>
    ({ headers, socket: { remoteAddress } }) as unknown as Parameters<
      typeof clientAddress
    >[0];

  it('takes the address Cloudflare saw when the request came from Cloudflare', () => {
    expect(
      clientAddress(
        request({
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': '198.51.100.1, 162.158.1.1',
        })
      )
    ).toBe('203.0.113.7');
    expect(
      clientAddress(
        request({ 'cf-connecting-ip': '2001:db8::7' }, '2606:4700:10::6814:1')
      )
    ).toBe('2001:db8::7');
  });

  it('ignores a Cloudflare header that did not come through Cloudflare', () => {
    expect(
      clientAddress(
        request({
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': '198.51.100.9',
        })
      )
    ).toBe('198.51.100.9');
    expect(clientAddress(request({ 'cf-connecting-ip': '203.0.113.7' }))).toBe(
      '10.0.0.1'
    );
  });

  it('ignores header values that are no address', () => {
    expect(
      clientAddress(
        request({
          'cf-connecting-ip': 'x'.repeat(5000),
          'x-forwarded-for': '162.158.1.1',
        })
      )
    ).toBe('162.158.1.1');
    expect(clientAddress(request({ 'x-forwarded-for': 'garbage' }))).toBe(
      '10.0.0.1'
    );
  });

  it('takes the last X-Forwarded-For entry, the one the proxy appended', () => {
    expect(
      clientAddress(request({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }))
    ).toBe('203.0.113.7');
    expect(
      clientAddress(request({ 'x-forwarded-for': '2.2.2.2,203.0.113.7' }))
    ).toBe('203.0.113.7');
  });

  it('falls back to the socket', () => {
    expect(clientAddress(request({}))).toBe('10.0.0.1');
  });
});
