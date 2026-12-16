import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import {
  COLLAB_ONLINE_MESSAGE,
  COLLAB_TICKET_MESSAGE,
} from '@wepublish/permissions';
import { CloseCode } from './close-codes';
import type { CollabConnection } from './collab-rooms.service';

export const CollabOnlineLimits = {
  connectionsPerTenant: 1000,
  connectionsPerUser: 20,
  framesPerSecond: 10,
} as const;

export const CollabOnlineTimings = {
  batch: 5_000,
  awayFor: 5 * 60_000,
} as const;

const AREA = /^[a-zA-Z][a-zA-Z.]{0,63}$/;

export type OnlinePerson = {
  id: string;
  name: string;
  image?: string;
  area: string;
  active: boolean;
};

export type OnlineNews = {
  self?: string;
  people: OnlinePerson[];
  gone: string[];
};

type Tab = {
  area: string;
  active: boolean;
  at: number;
  windowStart: number;
  frames: number;
  closed: boolean;
};

type Member = {
  person: OnlinePerson;
  tabs: Map<CollabConnection, Tab>;
  leaving?: NodeJS.Timeout;
};

type Tenant = {
  members: Map<string, Member>;
  sockets: Set<CollabConnection>;
  changed: Set<string>;
  flush?: NodeJS.Timeout;
};

const encode = (news: OnlineNews) => {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, COLLAB_ONLINE_MESSAGE);
  encoding.writeVarString(encoder, JSON.stringify(news));
  return encoding.toUint8Array(encoder);
};

@Injectable()
export class CollabOnline implements OnApplicationShutdown {
  private readonly tenants = new Map<string, Tenant>();
  private clock = 0;

  join(conn: CollabConnection): number | undefined {
    const tenant = this.tenants.get(conn.tenant) ?? {
      members: new Map(),
      sockets: new Set(),
      changed: new Set(),
    };
    const { id, name, image } = conn.identity;
    const known = tenant.members.get(id);

    if (tenant.sockets.size >= CollabOnlineLimits.connectionsPerTenant) {
      return CloseCode.TryAgainLater;
    }

    if ((known?.tabs.size ?? 0) >= CollabOnlineLimits.connectionsPerUser) {
      return CloseCode.TooMany;
    }

    const member: Member = known ?? {
      person: {
        id,
        name,
        ...(image ? { image } : {}),
        area: '',
        active: false,
      },
      tabs: new Map(),
    };

    clearTimeout(member.leaving);
    member.leaving = undefined;
    member.tabs.set(conn, {
      area: '',
      active: false,
      at: 0,
      windowStart: Date.now(),
      frames: 0,
      closed: false,
    });
    tenant.members.set(id, member);
    tenant.sockets.add(conn);
    this.tenants.set(conn.tenant, tenant);
    this.refresh(tenant, member, !known);

    conn.socket.send(
      encode({
        self: id,
        people: [...tenant.members.values()].map(({ person }) => person),
        gone: [],
      })
    );

    return undefined;
  }

  receive(conn: CollabConnection, data: Uint8Array) {
    const tenant = this.tenants.get(conn.tenant);
    const member = tenant?.members.get(conn.identity.id);
    const tab = member?.tabs.get(conn);

    if (!tenant || !member || !tab || tab.closed) {
      return;
    }

    const now = Date.now();

    if (now - tab.windowStart >= 1000) {
      tab.windowStart = now;
      tab.frames = 0;
    }

    if (++tab.frames > CollabOnlineLimits.framesPerSecond) {
      return this.close(conn, tab, CloseCode.TooMany);
    }

    try {
      const decoder = decoding.createDecoder(data);

      switch (decoding.readVarUint(decoder)) {
        case COLLAB_TICKET_MESSAGE:
          return conn.renew?.(decoding.readVarString(decoder));
        case COLLAB_ONLINE_MESSAGE: {
          const area = decoding.readVarString(decoder);
          const active = decoding.readVarUint(decoder) === 1;

          if (area !== '' && !AREA.test(area)) {
            return this.close(conn, tab, CloseCode.BadRequest);
          }

          tab.area = area;
          tab.active = active;
          tab.at = ++this.clock;

          return this.refresh(tenant, member);
        }
        default:
          return this.close(conn, tab, CloseCode.BadRequest);
      }
    } catch {
      return this.close(conn, tab, CloseCode.BadRequest);
    }
  }

  leave(conn: CollabConnection) {
    const tenant = this.tenants.get(conn.tenant);
    const member = tenant?.members.get(conn.identity.id);

    if (!tenant || !member?.tabs.delete(conn)) {
      return;
    }

    tenant.sockets.delete(conn);

    if (member.tabs.size === 0) {
      member.leaving = setTimeout(() => {
        tenant.members.delete(member.person.id);
        tenant.changed.add(member.person.id);
        this.schedule(tenant);
      }, CollabOnlineTimings.awayFor);
    }

    this.refresh(tenant, member);
  }

  onApplicationShutdown() {
    for (const tenant of this.tenants.values()) {
      clearTimeout(tenant.flush);

      for (const member of tenant.members.values()) {
        clearTimeout(member.leaving);
      }
    }

    this.tenants.clear();
  }

  private refresh(tenant: Tenant, member: Member, changed = false) {
    const tabs = [...member.tabs.values()];
    const latest = tabs.reduce<Tab | undefined>(
      (best, tab) => (tab.at > (best?.at ?? 0) ? tab : best),
      undefined
    );
    const area = latest?.area ?? member.person.area;
    const active = tabs.some(tab => tab.active);

    if (
      changed ||
      area !== member.person.area ||
      active !== member.person.active
    ) {
      member.person = { ...member.person, area, active };
      tenant.changed.add(member.person.id);
      this.schedule(tenant);
    }
  }

  private schedule(tenant: Tenant) {
    tenant.flush ??= setTimeout(
      () => this.flush(tenant),
      CollabOnlineTimings.batch
    );
  }

  private flush(tenant: Tenant) {
    tenant.flush = undefined;
    const news: OnlineNews = { people: [], gone: [] };

    for (const id of tenant.changed) {
      const member = tenant.members.get(id);

      if (member) {
        news.people.push(member.person);
      } else {
        news.gone.push(id);
      }
    }

    tenant.changed.clear();

    if (tenant.sockets.size) {
      const data = encode(news);
      tenant.sockets.forEach(conn => conn.socket.send(data));
    }

    if (!tenant.sockets.size && !tenant.members.size) {
      for (const [key, value] of this.tenants) {
        if (value === tenant) {
          this.tenants.delete(key);
        }
      }
    }
  }

  private close(conn: CollabConnection, tab: Tab, code: number) {
    tab.closed = true;
    conn.socket.close(code);
  }
}
