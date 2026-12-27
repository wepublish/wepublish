// @vitest-environment node
import {
  readSessionCookie,
  removeSessionCookie,
  writeSessionCookie,
} from './session-cookie';

const session = {
  __typename: 'SessionWithTokenWithoutUser',
  token: 'tok;en',
  createdAt: '2026-12-01T00:00:00.000Z',
  expiresAt: '2027-01-01T00:00:00.000Z',
};

const post = (body: string) =>
  new Request('https://www.hauptstadt.be/api/cookie', {
    method: 'POST',
    body,
    headers: { 'content-type': 'application/json' },
  });

const withCookie = (cookie: string) =>
  new Request('https://www.hauptstadt.be/api/cookie', { headers: { cookie } });

describe('/api/cookie', () => {
  it('writes the session as an HttpOnly cookie that expires with it', async () => {
    const response = await writeSessionCookie(post(JSON.stringify(session)));
    const cookie = response.headers.get('set-cookie') ?? '';

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({});
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(cookie).toMatch(/^auth\.token=/);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Expires=Fri, 01 Jan 2027 00:00:00 GMT');
  });

  it('reads back the session it wrote', async () => {
    const written = await writeSessionCookie(post(JSON.stringify(session)));
    const pair = (written.headers.get('set-cookie') ?? '').split(';')[0];

    const response = readSessionCookie(withCookie(`other=1; ${pair}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sessionToken: session });
  });

  it('answers without a session when there is no cookie, or a broken one', async () => {
    expect(
      await readSessionCookie(
        new Request('https://www.hauptstadt.be/api/cookie')
      ).json()
    ).toEqual({ sessionToken: null });
    expect(
      await readSessionCookie(withCookie('auth.token=%7Bnope')).json()
    ).toEqual({ sessionToken: null });
  });

  it('refuses a body that is not a session', async () => {
    expect((await writeSessionCookie(post('nope'))).status).toBe(400);
    expect((await writeSessionCookie(post('{}'))).status).toBe(400);
  });

  it('removes the cookie', () => {
    const response = removeSessionCookie();

    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toBe(
      'auth.token=; Path=/; Max-Age=0'
    );
  });
});
