import { Injectable, Logger } from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';
import { DistributedCounters } from '@wepublish/dragonfly/api';
import { clientAddress } from '@wepublish/utils/api/client-address';
import { createHash } from 'node:crypto';
import { isIPv6 } from 'node:net';

const WINDOW_MS = 60_000;
const PRUNE_EVERY_MS = 10_000;

export const RETRY_AFTER_SECONDS = WINDOW_MS / 1000;

export const SOON_RETRY_AFTER_SECONDS = 10;

/**
 * Requests per minute and key, counted in this process and, when Dragonfly
 * is configured, across replicas. Dragonfly being away never blocks a
 * request: the local count still holds.
 */
@Injectable()
export class McpRateLimiter {
  private local = new Map<string, { count: number; since: number }>();
  private prunedAt = 0;
  private logger = new Logger('McpRateLimiter');

  constructor(private counters: DistributedCounters) {}

  get size() {
    return this.local.size;
  }

  async allow(
    key: string,
    perMinute: number,
    { shared: isShared = true }: { shared?: boolean } = {}
  ): Promise<boolean> {
    const now = Date.now();
    const known = this.local.get(key);
    const entry =
      known && now - known.since < WINDOW_MS ?
        { count: known.count + 1, since: known.since }
      : { count: 1, since: now };

    this.prune(now);
    this.local.set(key, entry);

    // keys carry IPs and user ids: Dragonfly only sees a hash
    const shared =
      isShared ?
        await this.counters
          .increment(
            `mcp-rate:${createHash('sha256').update(key).digest('base64url')}:${Math.floor(now / WINDOW_MS)}`,
            WINDOW_MS
          )
          .catch(() => ({ status: 'unavailable' as const }))
      : ({ status: 'not-configured' } as const);

    if (entry.count === perMinute + 1) {
      this.logger.warn(
        `More than ${perMinute} requests per minute (${key.split(':')[0]})`
      );
    }

    return (
      entry.count <= perMinute &&
      !(shared.status === 'counted' && shared.count > perMinute)
    );
  }

  private prune(now: number) {
    if (now - this.prunedAt < PRUNE_EVERY_MS) {
      return;
    }

    this.prunedAt = now;

    for (const [key, { since }] of this.local) {
      if (now - since >= WINDOW_MS) {
        this.local.delete(key);
      }
    }
  }
}

const groups = (part: string) => part.split(':').filter(Boolean);

export function rateLimitAddress(req: NodeRequest): string {
  const address = clientAddress(req);
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];

  if (mapped || !isIPv6(address)) {
    return mapped ?? address;
  }

  const [head, tail] = address.split('::').map(groups);
  const zeros = Array(8 - head.length - (tail?.length ?? 0)).fill('0');

  return [...head, ...zeros, ...(tail ?? [])]
    .slice(0, 4)
    .map(group => Number.parseInt(group, 16).toString(16))
    .join(':');
}
