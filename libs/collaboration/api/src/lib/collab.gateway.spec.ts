import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { NodeAdapter } from '@nestjs/platform-node';
import { randomBytes } from 'crypto';
import { AddressInfo, connect as connectTcp, Socket } from 'net';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import * as Y from 'yjs';
import { websocketTransport } from '@wepublish/form/editor';
import {
  COLLAB_FRAME_BYTES,
  COLLAB_ONLINE_MESSAGE,
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_AUDIENCE,
  COLLAB_TICKET_EXPIRED,
  COLLAB_TICKET_MESSAGE,
  CollabFromServer,
  CollabToServer,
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
import {
  CloseCode,
  COLLAB_LEGACY_PROTOCOL,
  COLLAB_PROTOCOL,
} from './close-codes';
import {
  clientAddress,
  CollabGatewayLimits,
  CollabTimings,
} from './collab.gateway';
import { CollabRooms } from './collab-rooms.service';
import { CollabAuthService } from './collab-auth.service';
import { CollabOnline } from './collab-online.service';

const TENANTS = ['test', 'other', 'third', 'fourth', 'fifth'];
const FORGED = 'not-a-ticket';

const settings = vi.hoisted(() => ({
  collabURL: '',
  tickets: [] as string[],
  roomKey: Buffer.alloc(32, 7).toString('base64url'),
}));

vi.mock('@wepublish/editor/api', async importActual => ({
  ...(await importActual<typeof import('@wepublish/editor/api')>()),
  getSettings: () => settings,
  getApiClientV2: () => ({
    mutate: async () => ({
      data: { createCollabTicket: settings.tickets.shift() },
    }),
    query: async () => ({ data: { collabRoomKey: settings.roomKey } }),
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

const broadcast = (payload: number[]) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, CollabToServer.Broadcast);
  encoding.writeVarUint8Array(encoder, new Uint8Array(payload));
  return encoding.toUint8Array(encoder);
};

type Relayed = {
  type: number;
  peer?: number;
  payload?: number[];
  text?: string;
};

const read = (data: ArrayBuffer): Relayed => {
  const decoder = decoding.createDecoder(new Uint8Array(data));
  const type = decoding.readVarUint(decoder);

  if (type === CollabFromServer.Message) {
    return {
      type,
      peer: decoding.readVarUint(decoder),
      payload: [...decoding.readVarUint8Array(decoder)],
    };
  }

  return { type, text: new TextDecoder().decode(data) };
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

  const member = (room = 'tag:abc', tenant = 'test', ticket = TICKET) => {
    const socket = open(
      room,
      [COLLAB_PROTOCOL, ticket],
      `/${tenant}/v1/collab`
    );
    const frames: Relayed[] = [];
    socket.addEventListener('message', event =>
      frames.push(read((event as MessageEvent<ArrayBuffer>).data))
    );

    return {
      socket,
      frames,
      welcomed: () => frames[0]?.type === CollabFromServer.Welcome,
      messages: () =>
        frames.filter(({ type }) => type === CollabFromServer.Message),
    };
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
    sockets.splice(0).forEach(s => s.close());
    await app.close();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('relays what one editor sends to the others in the room as it came, naming the sender', async () => {
    const a = member();
    await waitFor(a.welcomed);
    const b = member('tag:abc', 'test', TICKET_B);
    await waitFor(b.welcomed);

    expect(b.frames[0].text).toContain('"id":"user-a","name":"user-a Tester"');
    await waitFor(() => a.frames.length === 2);
    expect(a.frames[1].text).toContain('"id":"user-b"');

    a.socket.send(broadcast([1, 2, 3]));
    await waitFor(() => b.messages().length === 1);

    expect(b.messages()[0].payload).toEqual([1, 2, 3]);
    expect(a.messages()).toEqual([]);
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
    const b = member('tag:abc', 'test', TICKET_B);
    await waitFor(b.welcomed);
    const auth = app.get(CollabAuthService);
    const admit = auth.admit.bind(auth);
    let release!: () => void;
    vi.spyOn(auth, 'admit').mockImplementationOnce(
      (...args) =>
        new Promise(resolve => {
          release = () => resolve(admit(...args));
        })
    );

    const socket = open();
    await new Promise(resolve => socket.addEventListener('open', resolve));
    socket.send(broadcast([7]));
    await new Promise(resolve => setTimeout(resolve, 50));
    release();

    await waitFor(() => b.messages().length === 1);
    expect(b.messages()[0].payload).toEqual([7]);
  });
  it('connects editor transports, which sync through the server without it reading anything', async () => {
    settings.collabURL = `${base}/test`;
    settings.tickets = [TICKET, TICKET_B];
    vi.stubGlobal('localStorage', { getItem: () => 'session-token' });
    const relayed: Uint8Array[] = [];
    const rooms = app.get(CollabRooms);
    const receive = rooms.receive.bind(rooms);
    vi.spyOn(rooms, 'receive').mockImplementation((conn, data) => {
      relayed.push(data);
      receive(conn, data);
    });
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const a = websocketTransport('tag:abc', docA, vi.fn());
    await a?.synced;
    const b = websocketTransport('tag:abc', docB, vi.fn());

    try {
      await b?.synced;
      docA.getMap('draft').set('title', '"shared secret"');
      a?.awareness.setLocalStateField('focus', 'confidential-field');

      await waitFor(
        () => docB.getMap('draft').get('title') === '"shared secret"'
      );
      await waitFor(() =>
        [...(b?.awareness.getStates().values() ?? [])].some(
          state => state['focus'] === 'confidential-field'
        )
      );
      const seen = relayed.map(data => Buffer.from(data).toString('latin1'));
      expect(seen.join()).not.toContain('shared secret');
      expect(seen.join()).not.toContain('confidential');
      expect(
        [...(b?.awareness.getStates().values() ?? [])].find(
          state => state['focus'] === 'confidential-field'
        )?.['user']
      ).toEqual({ id: 'user-a', name: 'user-a Tester' });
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
    const again = member();

    await waitFor(again.welcomed);
  });

  it('keeps sockets not admitted yet within 64 MiB at worst, and takes every frame an editor may send', () => {
    expect(
      CollabGatewayLimits.unadmittedSockets *
        (CollabGatewayLimits.maxPayload + CollabGatewayLimits.pendingBytes)
    ).toBeLessThanOrEqual(64 * 1024 * 1024);
    expect(CollabGatewayLimits.maxPayload).toBe(COLLAB_FRAME_BYTES);
  });
  it('closes a frame larger than an editor may send with 1009', async () => {
    const socket = open();
    const closed = closeCode(socket);
    await admitted(socket);

    socket.send(new Uint8Array(COLLAB_FRAME_BYTES + 1));

    expect(await closed).toBe(1009);
  });

  it('turns an editor speaking the old protocol away with 4404, so it stops retrying', async () => {
    const socket = open('tag:abc', [COLLAB_LEGACY_PROTOCOL, TICKET]);

    expect(await closeCode(socket)).toBe(CloseCode.NotFound);
    expect(socket.protocol).toBe(COLLAB_LEGACY_PROTOCOL);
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

  it('does not hold an unreachable API against the address, and asks it once until it may be back', async () => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    for (let i = 0; i < CollabGatewayLimits.failedAdmissionsPerAddress; i++) {
      expect(await closeCode(open())).toBe(CloseCode.InternalError);
    }

    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => jwks());
    vi.setSystemTime(Date.now() + 15_000);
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

  it('reads the keys of the tenant in the path', async () => {
    await admitted(
      open(undefined, [COLLAB_PROTOCOL, TICKET_OTHER], '/other/v1/collab')
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://other.api.test/.well-known/jwks.json'
    );
  });

  it('keeps the same room in two tenants apart', async () => {
    const a = member('tag:abc', 'test');
    const b = member('tag:abc', 'other', TICKET_OTHER);
    const c = member('tag:abc', 'test', TICKET_B);
    await waitFor(() => a.welcomed() && b.welcomed() && c.welcomed());

    a.socket.send(broadcast([1]));
    await waitFor(() => c.messages().length === 1);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(b.frames).toHaveLength(1);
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
    const other = member('tag:abc', 'other', TICKET_OTHER);
    await waitFor(other.welcomed);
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
    const again = member();

    await waitFor(again.welcomed);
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
    const a = member();
    await waitFor(a.welcomed);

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
