import { hkdfSync } from 'node:crypto';

/** A key of its own per purpose, derived from APP_SECRET_KEY so every replica gets the same one. */
export function deriveKey(purpose: string): Buffer {
  const secret = process.env['APP_SECRET_KEY'];

  if (!secret || secret.length < 16) {
    throw new Error(
      'APP_SECRET_KEY is missing or too short (must be >= 16 characters)'
    );
  }

  return Buffer.from(hkdfSync('sha256', secret, 'wepublish-mcp', purpose, 32));
}
