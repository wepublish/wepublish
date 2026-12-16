import { Logger } from '@nestjs/common';
import { createServer } from 'http';
import { AddressInfo } from 'net';
import {
  exportJWK,
  generateKeyPair,
  type JWK,
  type JWTPayload,
  type KeyLike,
  SignJWT,
} from 'jose';
import {
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_AUDIENCE,
  COLLAB_TICKET_EXPIRED,
} from '@wepublish/permissions';
import { CollabAuthService } from './collab-auth.service';
import {
  CloseCode,
  COLLAB_LEGACY_PROTOCOL,
  COLLAB_PROTOCOL,
} from './close-codes';
import { CollabApi } from './collab-api';

type Keys = { privateKey: KeyLike; jwk: JWK };

const keys = async (kid: string): Promise<Keys> => {
  const { privateKey, publicKey } = await generateKeyPair('EdDSA');

  return {
    privateKey,
    jwk: { ...(await exportJWK(publicKey)), kid, alg: 'EdDSA', use: 'sig' },
  };
};

const sign = (
  { privateKey, jwk }: Keys,
  claims: JWTPayload = {},
  expiresIn: string | number = '2m'
) =>
  new SignJWT({
    room: 'tag:abc',
    name: 'Ada Lovelace',
    tenant: 'test',
    ...claims,
  })
    .setProtectedHeader({ alg: 'EdDSA', kid: jwk.kid })
    .setIssuedAt()
    .setSubject('user-1')
    .setAudience(COLLAB_TICKET_AUDIENCE)
    .setExpirationTime(expiresIn)
    .sign(privateKey);

const jwks = (...published: Keys[]) =>
  new Response(JSON.stringify({ keys: published.map(({ jwk }) => jwk) }), {
    headers: { 'content-type': 'application/json' },
  });

const request = (
  ticket: string | null,
  room: string | null = 'tag:abc',
  protocol = ticket === null ? null : `${COLLAB_PROTOCOL}, ${ticket}`
) => ({
  url: room === null ? '/v1/collab' : `/v1/collab?room=${room}`,
  headers: protocol === null ? {} : { 'sec-websocket-protocol': protocol },
});

describe('CollabAuthService', () => {
  const fetchMock = vi.fn();
  let service: CollabAuthService;
  let logged: string[];
  let current: Keys;
  let other: Keys;
  let ticket: string;

  beforeAll(async () => {
    current = await keys('current');
    other = await keys('other');
  });

  beforeEach(async () => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_URL', 'http://{tenant}.api.test');
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => jwks(current));
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((...args) => {
      logged.push(args.map(String).join(' '));
    });
    service = new CollabAuthService(new CollabApi());
    ticket = await sign(current);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('admits a ticket signed by the API of the tenant', async () => {
    const result = await service.admit('test', request(ticket));

    expect(result).toMatchObject({
      ok: true,
      room: 'tag:abc',
      identity: { id: 'user-1', name: 'Ada Lovelace' },
    });
    expect(result.ok && result.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('reads the keys from the JWKS of the tenant, without following redirects', async () => {
    await service.admit('test', request(ticket));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://test.api.test/.well-known/jwks.json');
    expect(init).toMatchObject({ redirect: 'error' });
  });

  it('never sends the ticket anywhere', async () => {
    await service.admit('test', request(ticket));

    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain(ticket);
  });

  it('keeps the keys of a tenant instead of fetching them for every socket', async () => {
    await service.admit('test', request(ticket));
    await service.admit('test', request(ticket));
    await Promise.all([
      service.admit('other', request(ticket)),
      service.admit('other', request(ticket)),
    ]);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      'http://test.api.test/.well-known/jwks.json',
      'http://other.api.test/.well-known/jwks.json',
    ]);
  });

  it('hands out the profile picture of the ticket', async () => {
    const result = await service.admit(
      'test',
      request(await sign(current, { image: 'https://media.test/ada.webp' }))
    );

    expect(result).toMatchObject({
      identity: { image: 'https://media.test/ada.webp' },
    });
  });

  it('leaves the picture out when the ticket has none', async () => {
    const result = await service.admit('test', request(ticket));

    expect(result.ok && 'image' in result.identity).toBe(false);
  });

  it.each([
    ['another room', () => sign(current, { room: 'tag:xyz' })],
    ['no name', () => sign(current, { name: undefined })],
    [
      'another audience',
      () =>
        new SignJWT({ room: 'tag:abc', name: 'Ada' })
          .setProtectedHeader({ alg: 'EdDSA', kid: 'current' })
          .setIssuedAt()
          .setSubject('user-1')
          .setAudience('https://www.example.com')
          .setExpirationTime('2m')
          .sign(current.privateKey),
    ],
    [
      'no subject',
      () =>
        new SignJWT({ room: 'tag:abc', name: 'Ada' })
          .setProtectedHeader({ alg: 'EdDSA', kid: 'current' })
          .setIssuedAt()
          .setAudience(COLLAB_TICKET_AUDIENCE)
          .setExpirationTime('2m')
          .sign(current.privateKey),
    ],
    ['a key the tenant does not publish', () => sign(other)],
    [
      'a shared secret instead of the key',
      () =>
        new SignJWT({ room: 'tag:abc', name: 'Ada' })
          .setProtectedHeader({ alg: 'HS256', kid: 'current' })
          .setIssuedAt()
          .setSubject('user-1')
          .setAudience(COLLAB_TICKET_AUDIENCE)
          .setExpirationTime('2m')
          .sign(new TextEncoder().encode('x'.repeat(32))),
    ],
    ['garbage', async () => 'not-a-ticket'],
  ])(
    'refuses a ticket with %s with 4404, like an unknown tenant',
    async (_, make) => {
      expect(await service.admit('test', request(await make()))).toEqual({
        ok: false,
        code: CloseCode.NotFound,
      });
    }
  );

  it('lets the client come back with a new ticket when its ticket has expired', async () => {
    const expired = await sign(
      current,
      {},
      Math.floor(Date.now() / 1000) - 120
    );

    expect(await service.admit('test', request(expired))).toEqual({
      ok: false,
      code: COLLAB_TICKET_EXPIRED,
    });
  });

  it('treats a ticket older than five minutes as expired, whatever its expiry says', async () => {
    const old = await new SignJWT({ room: 'tag:abc', name: 'Ada' })
      .setProtectedHeader({ alg: 'EdDSA', kid: 'current' })
      .setIssuedAt(Math.floor(Date.now() / 1000) - 600)
      .setSubject('user-1')
      .setAudience(COLLAB_TICKET_AUDIENCE)
      .setExpirationTime('1h')
      .sign(current.privateKey);

    expect(await service.admit('test', request(old))).toEqual({
      ok: false,
      code: COLLAB_TICKET_EXPIRED,
    });
  });

  it('never lets a socket live more than five minutes past the ticket issue time', async () => {
    const long = await sign(current, {}, '1y');

    const result = await service.admit('test', request(long));

    expect(result.ok && result.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 5 * 60_000
    );
  });

  it.each([
    [null],
    [COLLAB_PROTOCOL],
    ['other, ticket'],
    [`${COLLAB_LEGACY_PROTOCOL}, ticket`],
    [`${COLLAB_PROTOCOL}, ticket, extra`],
  ])(
    'refuses the protocols %s with 4404 without fetching keys',
    async protocol => {
      expect(
        await service.admit('test', request('ticket', 'tag:abc', protocol))
      ).toEqual({ ok: false, code: CloseCode.NotFound });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it('admits a ticket for the online room', async () => {
    const ticketOnline = await sign(current, { room: COLLAB_ONLINE_ROOM });

    expect(
      await service.admit('test', request(ticketOnline, COLLAB_ONLINE_ROOM))
    ).toMatchObject({ ok: true, room: COLLAB_ONLINE_ROOM });
  });

  it.each([null, 'nope:abc', 'tag:a/b', 'tag:', 'online:abc'])(
    'refuses the room %s with 4404 without fetching keys',
    async room => {
      expect(await service.admit('test', request(ticket, room))).toEqual({
        ok: false,
        code: CloseCode.NotFound,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it('rejects a tenant that is no slug with 4404 without fetching keys', async () => {
    for (const tenant of ['', 'TEST', 'a.b', 'a@evil.com']) {
      expect(await service.admit(tenant, request(ticket))).toEqual({
        ok: false,
        code: CloseCode.NotFound,
      });
    }

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['answers 404', async () => new Response('', { status: 404 })],
    [
      'does not resolve',
      async () => {
        throw new TypeError('fetch failed', {
          cause: Object.assign(new Error('getaddrinfo ENOTFOUND'), {
            code: 'ENOTFOUND',
          }),
        });
      },
    ],
  ])(
    'rejects a tenant whose API %s with 4404 and does not keep it',
    async (_, reply) => {
      fetchMock.mockImplementation(reply);

      expect(await service.admit('nope', request(ticket))).toEqual({
        ok: false,
        code: CloseCode.NotFound,
      });

      fetchMock.mockImplementation(async () => jwks(current));

      expect(
        await service.admit(
          'nope',
          request(await sign(current, { tenant: 'nope' }))
        )
      ).toMatchObject({ ok: true });
    }
  );

  it.each([
    ['a 5xx', async () => new Response('', { status: 502 })],
    [
      'a network error',
      async () => {
        throw new TypeError('fetch failed');
      },
    ],
    ['a non-JSON answer', async () => new Response('<html>')],
    ['an empty key set', async () => new Response('{"keys": 1}')],
  ])(
    'answers %s with 1011, names the tenant and never logs the ticket',
    async (_, reply) => {
      fetchMock.mockImplementation(reply);

      expect(await service.admit('other', request(ticket))).toEqual({
        ok: false,
        code: CloseCode.InternalError,
      });
      expect(logged.join('\n')).toContain('[other]');
      expect(logged.join('\n')).not.toContain(ticket);
    }
  );

  it('remembers for fifteen seconds that the API failed, without asking it again', async () => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    fetchMock.mockImplementation(async () => new Response('', { status: 502 }));
    const failed = { ok: false, code: CloseCode.InternalError };

    expect(await service.admit('test', request(ticket))).toEqual(failed);
    fetchMock.mockImplementation(async () => jwks(current));

    expect(await service.admit('test', request(ticket))).toEqual(failed);
    expect(await service.verify('test', ticket, 'tag:abc')).toEqual(failed);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 15_000);

    expect(await service.admit('test', request(ticket))).toMatchObject({
      ok: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetches the keys again when the API has rotated its key', async () => {
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    await service.admit('test', request(ticket));
    const rotated = await keys('rotated');
    fetchMock.mockImplementation(async () => jwks(rotated));
    const fresh = await sign(rotated);

    expect(await service.admit('test', request(fresh))).toEqual({
      ok: false,
      code: CloseCode.NotFound,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 60_000);

    expect(await service.admit('test', request(fresh))).toMatchObject({
      ok: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['for another tenant', { tenant: 'other' }],
    ['that names no tenant', { tenant: undefined }],
  ])('refuses a ticket %s with 4404', async (_, claims) => {
    expect(
      await service.admit('test', request(await sign(current, claims)))
    ).toEqual({ ok: false, code: CloseCode.NotFound });
  });

  it('verifies a renewed ticket only for the same room and user', async () => {
    expect(
      await service.verify('test', ticket, 'tag:abc', 'user-1')
    ).toMatchObject({ ok: true });
    expect(await service.verify('test', ticket, 'tag:abc', 'user-2')).toEqual({
      ok: false,
      code: CloseCode.NotFound,
    });
    expect(await service.verify('test', ticket, 'tag:xyz', 'user-1')).toEqual({
      ok: false,
      code: CloseCode.NotFound,
    });
  });

  it('does not follow a redirect from the API', async () => {
    const hits: string[] = [];
    const elsewhere = createServer((req, res) => {
      hits.push(req.url ?? '');
      res.end(JSON.stringify({ keys: [current.jwk] }));
    });
    const api = createServer((_, res) => {
      const { port } = elsewhere.address() as AddressInfo;
      res.writeHead(307, { location: `http://127.0.0.1:${port}/internal` });
      res.end();
    });
    await Promise.all(
      [elsewhere, api].map(
        server =>
          new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
      )
    );
    vi.unstubAllGlobals();
    vi.stubEnv(
      'API_URL',
      `http://127.0.0.1:${(api.address() as AddressInfo).port}`
    );

    try {
      expect(
        await new CollabAuthService(new CollabApi()).admit(
          'test',
          request(ticket)
        )
      ).toEqual({ ok: false, code: CloseCode.InternalError });
      expect(hits).toEqual([]);
    } finally {
      api.close();
      elsewhere.close();
    }
  });
});
