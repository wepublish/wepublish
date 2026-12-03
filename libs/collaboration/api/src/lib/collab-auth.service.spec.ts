import { Logger } from '@nestjs/common';
import { CollabAuthService } from './collab-auth.service';
import { CloseCode } from './close-codes';

const TOKEN = 'secret-session-token';

const user = (permissions: string[]) => ({
  data: {
    me: {
      id: 'user-1',
      firstName: 'Ada',
      name: 'Lovelace',
      email: 'ada@example.com',
      permissions,
    },
    currentSession: { expiresAt: '2030-01-01T00:00:00.000Z' },
  },
});

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const request = (
  room: string | null = 'tag:abc',
  protocol: string | null = `wepublish-collab, ${TOKEN}`
) => ({
  url: room === null ? '/v1/collab' : `/v1/collab?room=${room}`,
  headers: protocol === null ? {} : { 'sec-websocket-protocol': protocol },
});

describe('CollabAuthService', () => {
  const fetchMock = vi.fn();
  let service: CollabAuthService;
  let logged: string[];

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_URL', 'http://api.test');
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      reply(user(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG']))
    );
    logged = [];
    vi.spyOn(Logger.prototype, 'error').mockImplementation((...args) => {
      logged.push(args.map(String).join(' '));
    });
    vi.spyOn(Logger.prototype, 'warn').mockImplementation((...args) => {
      logged.push(args.map(String).join(' '));
    });
    service = new CollabAuthService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('admits an editor with write permission', async () => {
    const result = await service.admit(request());

    expect(result).toEqual({
      ok: true,
      room: 'tag:abc',
      resource: 'tag',
      token: TOKEN,
      identity: { id: 'user-1', name: 'Ada Lovelace' },
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    });
  });

  it('asks the API for the session user with the bearer token', async () => {
    await service.admit(request());

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/v1');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      'content-type': 'application/json',
      authorization: `Bearer ${TOKEN}`,
    });
    expect(JSON.parse(init.body).query).toContain('permissions');
    expect(JSON.parse(init.body).query).toContain('currentSession');
  });

  it('admits singleton rooms without an id', async () => {
    fetchMock.mockResolvedValue(
      reply(user(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_SETTINGS']))
    );

    expect(await service.admit(request('settings'))).toMatchObject({
      ok: true,
      room: 'settings',
      resource: 'settings',
    });
  });

  it('falls back to the email when the user has no name', async () => {
    const body = user(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG']);
    body.data.me.firstName = null as unknown as string;
    body.data.me.name = '';
    fetchMock.mockResolvedValue(reply(body));

    expect(await service.admit(request())).toMatchObject({
      identity: { id: 'user-1', name: 'ada@example.com' },
    });
  });

  it.each([
    null,
    '',
    'tag:',
    'tag:a/b',
    'tag:abc:def',
    '1tag',
    'tag:' + 'a'.repeat(65),
  ])('rejects the room %s with 4400', async room => {
    expect(await service.admit(request(room))).toEqual({
      ok: false,
      code: CloseCode.BadRequest,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['unknown:abc', 'toString', 'constructor:x'])(
    'rejects the unknown resource %s with 4404',
    async room => {
      expect(await service.admit(request(room))).toEqual({
        ok: false,
        code: CloseCode.NotFound,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    null,
    'wepublish-collab',
    TOKEN,
    `other, ${TOKEN}`,
    `wepublish-collab, ${TOKEN}, extra`,
    'wepublish-collab, wep_apikey',
  ])('rejects the protocols %s with 4401 without asking the API', async p => {
    expect(await service.admit(request('tag:abc', p))).toEqual({
      ok: false,
      code: CloseCode.Unauthorized,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid session with 4401', async () => {
    fetchMock.mockResolvedValue(
      reply({
        errors: [
          { message: 'Forbidden resource', extensions: { code: 'FORBIDDEN' } },
        ],
        data: null,
      })
    );

    expect(await service.admit(request())).toEqual({
      ok: false,
      code: CloseCode.Unauthorized,
    });
  });

  it('rejects an unauthenticated answer with 4401', async () => {
    fetchMock.mockResolvedValue(
      reply({
        errors: [
          { message: 'Unauthorized', extensions: { code: 'UNAUTHENTICATED' } },
        ],
        data: null,
      })
    );

    expect(await service.admit(request())).toMatchObject({
      code: CloseCode.Unauthorized,
    });
  });

  it('rejects a null user with 4401', async () => {
    fetchMock.mockResolvedValue(
      reply({ data: { me: null, currentSession: { expiresAt: null } } })
    );

    expect(await service.admit(request())).toMatchObject({
      code: CloseCode.Unauthorized,
    });
  });

  it('rejects an HTTP 401 with 4401', async () => {
    fetchMock.mockResolvedValue(reply({}, 401));

    expect(await service.admit(request())).toMatchObject({
      code: CloseCode.Unauthorized,
    });
  });

  it('rejects a user who cannot log into the editor with 4403', async () => {
    fetchMock.mockResolvedValue(reply(user(['CAN_UPDATE_TAG'])));

    expect(await service.admit(request())).toEqual({
      ok: false,
      code: CloseCode.Forbidden,
    });
  });

  it('keeps read-only users out with 4403', async () => {
    fetchMock.mockResolvedValue(
      reply(user(['CAN_LOGIN_EDITOR', 'CAN_GET_TAGS']))
    );

    expect(await service.admit(request())).toEqual({
      ok: false,
      code: CloseCode.Forbidden,
    });
  });

  it.each([
    ['a 5xx', () => Promise.resolve(reply({}, 502))],
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    [
      'an internal GraphQL error',
      () =>
        Promise.resolve(
          reply({
            errors: [
              {
                message: 'boom',
                extensions: { code: 'INTERNAL_SERVER_ERROR' },
              },
            ],
            data: null,
          })
        ),
    ],
    ['a non-JSON answer', () => Promise.resolve(new Response('<html>'))],
  ])('answers %s with 1011 and never logs the token', async (_, impl) => {
    fetchMock.mockImplementation(impl);

    expect(await service.admit(request())).toEqual({
      ok: false,
      code: CloseCode.InternalError,
    });
    expect(logged.length).toBeGreaterThan(0);
    expect(logged.join('\n')).not.toContain(TOKEN);
  });

  it('fails with 1011 when API_URL is not configured', async () => {
    vi.stubEnv('API_URL', '');

    expect(await service.admit(request())).toMatchObject({
      code: CloseCode.InternalError,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rechecks a session through the same call', async () => {
    expect(await service.authorize(TOKEN, 'tag')).toMatchObject({ ok: true });

    fetchMock.mockResolvedValue(reply(user(['CAN_LOGIN_EDITOR'])));
    expect(await service.authorize(TOKEN, 'tag')).toEqual({
      ok: false,
      code: CloseCode.Forbidden,
    });

    fetchMock.mockResolvedValue(
      reply({
        errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
        data: null,
      })
    );
    expect(await service.authorize(TOKEN, 'tag')).toEqual({
      ok: false,
      code: CloseCode.Unauthorized,
    });
  });

  it('accepts sessions without an expiry', async () => {
    const body = user(['CAN_LOGIN_EDITOR', 'CAN_UPDATE_TAG']);
    (body.data.currentSession as { expiresAt: string | null }).expiresAt = null;
    fetchMock.mockResolvedValue(reply(body));

    expect(await service.admit(request())).toMatchObject({
      ok: true,
      expiresAt: null,
    });
  });
});
