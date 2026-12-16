/**
 * The one token format of every public newsletter link (§6.5):
 *
 *     base64url( v(1) | kind(1) | id(16) | link(2) | mac(10) )   30 bytes, 40 characters
 *
 * `id` is the delivery's uuid, or the campaign's for the web version; `link`
 * is a click's link position (`0xFFFF` for the honeypot), 0 otherwise. The mac
 * is the first 10 bytes of HMAC-SHA256 under key `v`. No URL is in the token:
 * the redirect only goes to stored links, so it cannot become an open redirect.
 *
 * A key is never retired for verification, because an unsubscribe link has to
 * keep working; a new key is added under a new `v` and signs from then on.
 */
import { createHmac, timingSafeEqual } from 'crypto';

export type NewsletterTokenKind = 'open' | 'click' | 'unsubscribe' | 'web';

export interface NewsletterTokenPayload {
  kind: NewsletterTokenKind;
  id: string;
  link?: number;
}

const KINDS: NewsletterTokenKind[] = ['open', 'click', 'unsubscribe', 'web'];
const TOKEN_BYTES = 30;
const BODY_BYTES = 20;
const MAC_BYTES = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The honeypot's link position: no link row has it (§6.7). */
export const HONEYPOT_POSITION = 0xffff;

/** Every newsletter token is this long, which the size count relies on (§6.6). */
export const NEWSLETTER_TOKEN_LENGTH = 40;

/**
 * `NEWSLETTER_TRACKING_SECRET` is key 1, `NEWSLETTER_TRACKING_SECRET_V2` key 2
 * and so on. Each must be at least 32 bytes.
 */
export function trackingKeysFromEnv(
  env: Record<string, string | undefined>
): Map<number, Buffer> {
  const keys = new Map<number, Buffer>();

  for (const [name, value] of Object.entries(env)) {
    const match = /^NEWSLETTER_TRACKING_SECRET(?:_V(\d+))?$/.exec(name);

    if (!match || !value) {
      continue;
    }

    if (Buffer.byteLength(value, 'utf8') < 32) {
      throw new Error(`${name} must be at least 32 bytes`);
    }

    const version = match[1] ? Number(match[1]) : 1;

    if (version < 1 || version > 255) {
      throw new Error(`${name}: the key version must be between 1 and 255`);
    }

    keys.set(version, Buffer.from(value, 'utf8'));
  }

  return keys;
}

export class NewsletterTokens {
  private readonly current: number;

  constructor(private readonly keys: Map<number, Buffer>) {
    if (!keys.size) {
      throw new Error('NewsletterTokens needs at least one key');
    }

    this.current = Math.max(...keys.keys());
  }

  private mac(version: number, body: Buffer) {
    const key = this.keys.get(version);

    return key ?
        createHmac('sha256', key).update(body).digest().subarray(0, MAC_BYTES)
      : undefined;
  }

  sign({ kind, id, link = 0 }: NewsletterTokenPayload): string {
    if (!UUID.test(id)) {
      throw new Error(`Not a uuid: ${id}`);
    }

    const body = Buffer.alloc(BODY_BYTES);
    body[0] = this.current;
    body[1] = KINDS.indexOf(kind) + 1;
    Buffer.from(id.replace(/-/g, ''), 'hex').copy(body, 2);
    body.writeUInt16BE(link, 18);

    return Buffer.concat([
      body,
      this.mac(this.current, body) as Buffer,
    ]).toString('base64url');
  }

  verify(token: string): Required<NewsletterTokenPayload> | null {
    if (
      typeof token !== 'string' ||
      token.length !== NEWSLETTER_TOKEN_LENGTH ||
      !/^[A-Za-z0-9_-]+$/.test(token)
    ) {
      return null;
    }

    const bytes = Buffer.from(token, 'base64url');

    if (bytes.length !== TOKEN_BYTES) {
      return null;
    }

    const body = bytes.subarray(0, BODY_BYTES);
    const expected = this.mac(body[0], body);
    const kind = KINDS[body[1] - 1];

    if (
      !expected ||
      !kind ||
      !timingSafeEqual(expected, bytes.subarray(BODY_BYTES))
    ) {
      return null;
    }

    const hex = body.subarray(2, 18).toString('hex');

    return {
      kind,
      id: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
      link: body.readUInt16BE(18),
    };
  }
}
