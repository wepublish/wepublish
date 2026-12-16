import { Injectable } from '@nestjs/common';
import { DistributedCounters } from '@wepublish/dragonfly/api';
import { createHash } from 'node:crypto';

const WINDOW_MS = 60_000;
const PRUNE_INTERVAL_MS = 1_000;
/** Keys tracked per kind; every further key of that kind is counted together. */
export const MAX_LOCAL_KEYS = 10_000;
const OTHER_KEYS = '*';

type Count = { count: number; since: number };

/**
 * Requests per minute and key, counted in this process and, when Dragonfly
 * is configured, across replicas. Dragonfly being away never blocks a
 * request: the local count still holds.
 *
 * A key is `<kind>:<who>`. Each kind has room of its own, so addresses nobody
 * has verified (`oauth:`, `mcp-failed:`) can neither fill the memory nor push
 * signed-in users (`mcp:`) into the count the untracked keys share.
 */
@Injectable()
export class McpRateLimiter {
  private local = new Map<string, Map<string, Count>>();
  private prunedAt = 0;

  constructor(private counters: DistributedCounters) {}

  async allow(key: string, perMinute: number): Promise<boolean> {
    const now = Date.now();
    const kind = key.slice(0, key.indexOf(':') + 1);
    const counts = this.local.get(kind) ?? new Map<string, Count>();

    this.local.set(kind, counts);
    this.prune(now);

    const counted =
      counts.has(key) || counts.size < MAX_LOCAL_KEYS ?
        key
      : `${kind}${OTHER_KEYS}`;
    const known = counts.get(counted);
    const entry =
      known && now - known.since < WINDOW_MS ?
        { count: known.count + 1, since: known.since }
      : { count: 1, since: now };

    counts.set(counted, entry);

    // Keys carry IPs and user ids: Dragonfly only sees a hash. The minute is
    // part of the name because every count renews the expiry there, so a name
    // that stays in use would never start over.
    const shared = await this.counters
      .increment(
        `mcp-rate:${Math.floor(now / WINDOW_MS)}:${createHash('sha256').update(counted).digest('base64url')}`,
        WINDOW_MS
      )
      .catch(() => ({ status: 'unavailable' as const }));

    return (
      entry.count <= perMinute &&
      !(shared.status === 'counted' && shared.count > perMinute)
    );
  }

  /**
   * Drops the counts whose minute is over, once a kind is full. Not on every
   * request: that is a look at every key.
   */
  private prune(now: number) {
    if (now - this.prunedAt < PRUNE_INTERVAL_MS) {
      return;
    }

    this.prunedAt = now;

    for (const counts of this.local.values()) {
      if (counts.size < MAX_LOCAL_KEYS) {
        continue;
      }

      for (const [key, { since }] of counts) {
        if (now - since >= WINDOW_MS) {
          counts.delete(key);
        }
      }
    }
  }
}
