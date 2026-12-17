import { createHash, randomBytes } from 'node:crypto';

const sha = (value: string) =>
  createHash('sha256').update(value).digest('base64url');

/** A browser stand-in: follows nothing on its own, keeps cookies by path. */
export class CookieBrowser {
  private jar = new Map<string, { value: string; path: string }>();

  plant(from: CookieBrowser, name: RegExp, { keepPath = false } = {}) {
    for (const [cookie, { value, path }] of from.jar) {
      if (name.test(cookie)) {
        this.jar.set(cookie, {
          value,
          path: (keepPath && this.jar.get(cookie)?.path) || path,
        });
      }
    }
  }

  async go(url: string, init: RequestInit = {}) {
    const path = new URL(url).pathname;
    const cookie = [...this.jar]
      .filter(([, c]) => path.startsWith(c.path) && c.value)
      .map(([name, c]) => `${name}=${c.value}`)
      .join('; ');
    const res = await fetch(url, {
      ...init,
      redirect: 'manual',
      headers: { ...(init.headers as object), ...(cookie && { cookie }) },
    });

    for (const raw of res.headers.getSetCookie()) {
      const [pair, ...attributes] = raw.split(';');
      const [name, value] = pair.split('=');
      const pathAttribute = attributes
        .map(a => a.trim())
        .find(a => a.toLowerCase().startsWith('path='));

      this.jar.set(name.trim(), {
        value,
        path: pathAttribute?.split('=')[1] ?? '/',
      });
    }

    return res;
  }
}

export const pkce = () => {
  const verifier = randomBytes(32).toString('base64url');

  return { verifier, challenge: sha(verifier) };
};

export const basic = (clientId: string, secret: string) =>
  `Basic ${Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(secret)}`).toString('base64')}`;
