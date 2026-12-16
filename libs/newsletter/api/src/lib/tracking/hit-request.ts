import type { IncomingMessage } from 'node:http';
import { HitRequest } from './newsletter-tracking.service';

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || null;

/**
 * What a hit keeps of its request. The address only feeds the classifier and
 * a shortened prefix (P14); a forged header can at worst make a hit look like
 * a machine.
 */
export function hitRequestOf(req: IncomingMessage): HitRequest {
  return {
    method: req.method ?? 'GET',
    ip:
      first(req.headers['cf-connecting-ip']) ??
      first(req.headers['x-forwarded-for']) ??
      req.socket?.remoteAddress ??
      null,
    userAgent: req.headers['user-agent']?.trim() || null,
  };
}
