import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { DragonflyConnection } from '@wepublish/dragonfly/api';
import { randomUUID } from 'node:crypto';
import type { Occupancy } from '../graphql/operation-slots';

export type LoadOutcome = 'ok' | 'error' | 'refused';

export type LoadCount = {
  calls: number;
  errors: number;
  refused: number;
  durationMs: number;
};

type Tally = [
  calls: number,
  errors: number,
  refused: number,
  durationMs: number,
  lastAt: number,
];

export type ClientLoad = {
  clientId: string;
  minutes: (LoadCount & { start: Date })[];
  lastHour: LoadCount;
  lastDay: LoadCount;
  lastUsedAt?: Date;
};

export type LoadReport = Occupancy & {
  clients: ClientLoad[];
  sharedAcrossReplicas: boolean;
};

type Day = { first: number; clients: Map<string, ClientDay> };

type ClientDay = { counts: Float64Array; lastAt: number };

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;
const COUNTS = 4;
const KEEP_MS = (DAY_MINUTES + 10) * MINUTE_MS;
const WRITE_EVERY_MS = 10_000;
const KEYS_PER_READ = 500;
const MOST_REPLICAS_PER_MINUTE = 100;
const NOT_HERE: Occupancy = { running: 0, waiting: 0, capacity: 0 };

const minuteOf = (time: number) => Math.floor(time / MINUTE_MS);

const indexKey = (minute: number) => `mcp-load:${minute}`;

const isTally = (value: unknown): value is Tally =>
  Array.isArray(value) &&
  value.length === 5 &&
  value.every(part => Number.isFinite(part) && part >= 0);

function put(day: Day, minute: number, clientId: string, tally: Tally) {
  const offset = minute - day.first;

  if (offset < 0 || offset >= DAY_MINUTES) {
    return;
  }

  const client = day.clients.get(clientId) ?? {
    counts: new Float64Array(DAY_MINUTES * COUNTS),
    lastAt: 0,
  };

  for (let index = 0; index < COUNTS; index++) {
    client.counts[offset * COUNTS + index] += tally[index];
  }

  client.lastAt = Math.max(client.lastAt, tally[4]);
  day.clients.set(clientId, client);
}

function sum(counts: Float64Array, from: number, to: number): LoadCount {
  const total = [0, 0, 0, 0];

  for (let offset = from; offset < to; offset++) {
    for (let index = 0; index < COUNTS; index++) {
      total[index] += counts[offset * COUNTS + index];
    }
  }

  const [calls, errors, refused, durationMs] = total;

  return { calls, errors, refused, durationMs };
}

@Injectable()
export class McpLoadService implements OnModuleDestroy {
  private readonly replica = randomUUID();
  private tallies = new Map<number, Map<string, Tally>>();
  private unwritten = new Set<number>();
  private places = new Map<number, number>();
  private timer?: NodeJS.Timeout;
  private writing?: Promise<void>;
  private occupancy: () => Occupancy = () => NOT_HERE;
  private logger = new Logger('McpLoad');

  constructor(private connection: DragonflyConnection) {}

  watch(occupancy: () => Occupancy) {
    this.occupancy = occupancy;
  }

  record(clientId: string, outcome: LoadOutcome, durationMs = 0) {
    const now = Date.now();
    const minute = minuteOf(now);
    const clients = this.tallies.get(minute) ?? new Map<string, Tally>();
    const tally = clients.get(clientId) ?? [0, 0, 0, 0, 0];

    if (!this.tallies.has(minute)) {
      this.forgetBefore(minute - DAY_MINUTES);
    }

    if (outcome === 'refused') {
      tally[2]++;
    } else {
      tally[0]++;
      tally[1] += outcome === 'error' ? 1 : 0;
      tally[3] += Math.max(0, durationMs);
    }

    tally[4] = now;
    clients.set(clientId, tally);
    this.tallies.set(minute, clients);
    this.unwritten.add(minute);

    if (this.connection.shared && !this.timer) {
      this.timer = setInterval(() => void this.write(), WRITE_EVERY_MS);
      this.timer.unref?.();
    }
  }

  async read(minutes: number): Promise<LoadReport> {
    const current = minuteOf(Date.now());
    const day: Day = { first: current - DAY_MINUTES + 1, clients: new Map() };

    for (const [minute, clients] of this.tallies) {
      clients.forEach((tally, clientId) => put(day, minute, clientId, tally));
    }

    const shared = await this.addOthers(day, current);

    return {
      ...this.occupancy(),
      sharedAcrossReplicas: shared,
      clients: [...day.clients]
        .map(([clientId, { counts, lastAt }]) => ({
          clientId,
          minutes: Array.from({ length: minutes }, (_, index) => {
            const offset = DAY_MINUTES - minutes + index;

            return {
              start: new Date((day.first + offset) * MINUTE_MS),
              ...sum(counts, offset, offset + 1),
            };
          }),
          lastHour: sum(counts, DAY_MINUTES - 60, DAY_MINUTES),
          lastDay: sum(counts, 0, DAY_MINUTES),
          ...(lastAt > 0 && { lastUsedAt: new Date(lastAt) }),
        }))
        .sort(
          (a, b) =>
            (b.lastUsedAt?.getTime() ?? 0) - (a.lastUsedAt?.getTime() ?? 0)
        ),
    };
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    this.timer = undefined;
    await this.write();
  }

  private forgetBefore(oldest: number) {
    for (const minute of this.tallies.keys()) {
      if (minute < oldest) {
        this.tallies.delete(minute);
        this.unwritten.delete(minute);
        this.places.delete(minute);
      }
    }
  }

  private write() {
    this.writing ??= this.writeUnwritten()
      .catch(error =>
        this.logger.warn(
          `Could not share the MCP load: ${(error as Error)?.name}`
        )
      )
      .finally(() => (this.writing = undefined));

    return this.writing;
  }

  private async writeUnwritten() {
    if (!this.connection.shared) {
      return;
    }

    for (const minute of [...this.unwritten].sort((a, b) => a - b)) {
      const clients = this.tallies.get(minute);

      if (!clients) {
        this.unwritten.delete(minute);
        continue;
      }

      const place = this.places.get(minute) ?? (await this.claim(minute));

      if (place === undefined) {
        return;
      }

      this.unwritten.delete(minute);
      const written = await this.connection.set(
        `${indexKey(minute)}:${place}`,
        JSON.stringify({
          replica: this.replica,
          clients: Object.fromEntries(clients),
        }),
        { px: KEEP_MS }
      );

      if (!written.ok) {
        this.unwritten.add(minute);

        return;
      }
    }
  }

  private async claim(minute: number) {
    const key = indexKey(minute);
    const created = await this.connection.set(key, '0', {
      px: KEEP_MS,
      nx: true,
    });

    if (!created.ok) {
      return undefined;
    }

    const place = await this.connection.incr(key);

    if (!place.ok) {
      return undefined;
    }

    this.places.set(minute, place.value);

    return place.value;
  }

  private async addOthers(day: Day, current: number) {
    if (!this.connection.shared) {
      return false;
    }

    try {
      const minutes = Array.from(
        { length: current - day.first + 1 },
        (_, index) => day.first + index
      );
      const counts = await this.readKeys(minutes.map(indexKey));

      if (!counts) {
        return false;
      }

      const places = minutes.flatMap((minute, index) =>
        Array.from(
          {
            length: Math.min(
              Number(counts[index]) || 0,
              MOST_REPLICAS_PER_MINUTE
            ),
          },
          (_, place) => ({ minute, key: `${indexKey(minute)}:${place + 1}` })
        )
      );
      const values = await this.readKeys(places.map(({ key }) => key));

      if (!values) {
        return false;
      }

      values.forEach((value, index) =>
        Object.entries(this.othersIn(value)).forEach(([clientId, tally]) => {
          if (isTally(tally)) {
            put(day, places[index].minute, clientId, tally);
          }
        })
      );

      return true;
    } catch (error) {
      this.logger.warn(
        `Could not read the MCP load of other replicas: ${(error as Error)?.name}`
      );

      return false;
    }
  }

  private othersIn(value: string | null): Record<string, unknown> {
    try {
      const { replica, clients } = JSON.parse(value ?? 'null') ?? {};

      return (
          replica !== this.replica && clients && typeof clients === 'object'
        ) ?
          clients
        : {};
    } catch {
      return {};
    }
  }

  private async readKeys(keys: string[]) {
    const values: (string | null)[] = [];

    for (let start = 0; start < keys.length; start += KEYS_PER_READ) {
      const reply = await this.connection.mget(
        keys.slice(start, start + KEYS_PER_READ)
      );

      if (!reply.ok) {
        return undefined;
      }

      values.push(...reply.value);
    }

    return values;
  }
}
