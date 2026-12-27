import { AuthTokenStorageKey } from '@wepublish/authentication/website';
import { FullSessionWithTokenWithoutUserFragment } from '@wepublish/website/api';

// The attributes cookies-next wrote for pages/api/cookie.ts.
const attributes = (expires: Date) =>
  [
    'Path=/',
    `Expires=${expires.toUTCString()}`,
    'HttpOnly',
    'SameSite=Strict',
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
  ].join('; ');

const readSessionToken = (request: Request) => {
  const prefix = `${AuthTokenStorageKey}=`;
  const value = request.headers
    .get('cookie')
    ?.split(';')
    .map(part => part.trim())
    .find(part => part.startsWith(prefix))
    ?.slice(prefix.length);

  if (!value) {
    return null;
  }

  try {
    return JSON.parse(
      decodeURIComponent(value)
    ) as FullSessionWithTokenWithoutUserFragment;
  } catch {
    return null;
  }
};

export const readSessionCookie = (request: Request) =>
  Response.json({ sessionToken: readSessionToken(request) });

export const writeSessionCookie = async (request: Request) => {
  const session = (await request
    .json()
    .catch(() => null)) as FullSessionWithTokenWithoutUserFragment | null;
  const expires = new Date(session?.expiresAt ?? NaN);

  if (Number.isNaN(expires.getTime())) {
    return Response.json(
      { error: 'Not a session.' },
      { status: 400, headers: { 'cache-control': 'no-store' } }
    );
  }

  return Response.json(
    {},
    {
      status: 201,
      headers: {
        'cache-control': 'no-store',
        'set-cookie': `${AuthTokenStorageKey}=${encodeURIComponent(JSON.stringify(session))}; ${attributes(expires)}`,
      },
    }
  );
};

export const removeSessionCookie = () =>
  new Response(null, {
    status: 204,
    headers: {
      'set-cookie': `${AuthTokenStorageKey}=; Path=/; Max-Age=0`,
    },
  });
