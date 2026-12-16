import { Injectable } from '@nestjs/common';
import { DistributedCounters } from '@wepublish/dragonfly/api';
import { createHash } from 'node:crypto';

const WINDOW_MS = 60_000;
const MAX_LOCAL_KEYS = 10_000;

/**
 * Requests per minute and key, counted in this process and, when Dragonfly
 * is configured, across replicas. Dragonfly being away never blocks a
 * request: the local count still holds.
 */
@Injectable()
export class McpRateLimiter {
  private local = new Map<string, { count: number; since: number }>();

  constructor(private counters: DistributedCounters) {}

  async allow(key: string, perMinute: number): Promise<boolean> {
    const now = Date.now();
    const known = this.local.get(key);
    const entry =
      known && now - known.since < WINDOW_MS ?
        { count: known.count + 1, since: known.since }
      : { count: 1, since: now };

    this.prune(now);
    this.local.set(key, entry);

    // keys carry IPs and user ids: Dragonfly only sees a hash
    const shared = await this.counters
      .increment(
        `mcp-rate:${createHash('sha256').update(key).digest('base64url')}`,
        WINDOW_MS
      )
      .catch(() => ({ status: 'unavailable' as const }));

    return (
      entry.count <= perMinute &&
      !(shared.status === 'counted' && shared.count > perMinute)
    );
  }

  usedUp(key: string, perMinute: number): boolean {
    const known = this.local.get(key);

    return (
      !!known &&
      Date.now() - known.since < WINDOW_MS &&
      known.count >= perMinute
    );
  }

  private prune(now: number) {
    if (this.local.size < MAX_LOCAL_KEYS) {
      return;
    }

    for (const [key, { since }] of this.local) {
      if (now - since >= WINDOW_MS) {
        this.local.delete(key);
      }
    }
  }
}
