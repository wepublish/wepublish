import { Logger } from '@nestjs/common';
import { IncomingMessage } from 'http';
import { OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import {
  COLLAB_ONLINE_ROOM,
  COLLAB_TICKET_EXPIRED,
} from '@wepublish/permissions';
import {
  CollabAdmission,
  CollabAuthService,
  CollabDenial,
} from './collab-auth.service';
import {
  CollabConnection,
  CollabLimits,
  CollabRooms,
  CollabSocket,
} from './collab-rooms.service';
import { CollabApi } from './collab-api';
import { CollabOnline } from './collab-online.service';
import { RoutedRequest } from './collab-ws-adapter';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';
import { adjust, count } from './counts';

const OPEN = 1;

export const CollabGatewayLimits = {
  pendingBytes: 256 * 1024,
  pendingAdmissions: 100,
  pendingAdmissionsPerTenant: 25,
  failedAdmissionsPerAddress: 30,
} as const;

export const CollabTimings = {
  ping: 30_000,
  failureWindow: 60_000,
} as const;

export const clientAddress = (req: IncomingMessage) => {
  const cloudflare = req.headers['cf-connecting-ip'];
  const proxied = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .at(-1)
    ?.trim();

  return (
    (typeof cloudflare === 'string' && cloudflare) ||
    proxied ||
    req.socket.remoteAddress ||
    ''
  );
};

type CollabClient = CollabSocket & {
  readonly readyState: number;
  on(event: 'message', listener: (data: Buffer | Buffer[]) => void): unknown;
  on(event: 'pong' | 'close', listener: () => void): unknown;
  ping(): void;
  terminate(): void;
};

const toBytes = (data: Buffer | Buffer[]) =>
  Array.isArray(data) ? Buffer.concat(data) : data;

@WebSocketGateway({
  path: '/:tenant/v1/collab',
  maxPayload: CollabLimits.documentBytes * 2,
  handleProtocols: (protocols: Set<string>) =>
    protocols.has(COLLAB_PROTOCOL) ? COLLAB_PROTOCOL : false,
})
export class CollabGateway implements OnGatewayConnection {
  private readonly logger = new Logger(CollabGateway.name);

  constructor(
    private readonly auth: CollabAuthService,
    private readonly rooms: CollabRooms,
    private readonly online: CollabOnline,
    private readonly api: CollabApi
  ) {}

  handleConnection(client: CollabClient, req: RoutedRequest) {
    const tenant = req.params?.['tenant'] ?? '';
    const address = clientAddress(req);

    if (!this.api.url(tenant)) {
      return client.close(CloseCode.NotFound);
    }

    if (
      this.failures(address) >=
        CollabGatewayLimits.failedAdmissionsPerAddress ||
      this.rooms.admitting >= CollabGatewayLimits.pendingAdmissions ||
      count(this.rooms.tenantAdmissions, tenant) >=
        CollabGatewayLimits.pendingAdmissionsPerTenant
    ) {
      return client.close(CloseCode.TryAgainLater);
    }

    const pending: Buffer[] = [];
    let conn: CollabConnection | undefined;
    let hub: CollabRooms | CollabOnline = this.rooms;
    let expiry: NodeJS.Timeout | undefined;
    let ping: NodeJS.Timeout | undefined;
    let pendingBytes = 0;
    let refused = false;
    let renewing = false;
    let alive = true;

    const expireAt = (at: Date) => {
      clearTimeout(expiry);
      expiry = setTimeout(
        () => client.close(COLLAB_TICKET_EXPIRED),
        Math.max(at.getTime() - Date.now(), 0)
      );
    };

    const renew = async (ticket: string) => {
      if (!conn || renewing) {
        return;
      }

      renewing = true;
      const result = await this.auth
        .verify(tenant, ticket, conn.room, conn.identity.id)
        .catch((): CollabDenial => ({
          ok: false,
          code: CloseCode.InternalError,
        }))
        .finally(() => {
          renewing = false;
        });

      if (client.readyState !== OPEN) {
        return;
      }

      if (result.ok) {
        return expireAt(result.expiresAt);
      }

      if (result.code !== CloseCode.InternalError) {
        client.close(
          result.code === COLLAB_TICKET_EXPIRED ?
            COLLAB_TICKET_EXPIRED
          : CloseCode.Unauthorized
        );
      }
    };

    const refuse = (code: number) => {
      refused = true;
      pending.length = 0;
      client.close(code);
    };

    client.on('message', data => {
      if (conn) {
        return hub.receive(conn, toBytes(data));
      }

      if (refused) {
        return;
      }

      const bytes = toBytes(data);
      pendingBytes += bytes.byteLength;

      if (pendingBytes > CollabGatewayLimits.pendingBytes) {
        return refuse(CloseCode.TooMany);
      }

      pending.push(bytes);
    });

    client.on('pong', () => {
      alive = true;
    });

    client.on('close', () => {
      clearTimeout(expiry);
      clearInterval(ping);

      if (conn) {
        hub.leave(conn);
      }
    });

    const start = async () => {
      this.rooms.admitting++;
      adjust(this.rooms.tenantAdmissions, tenant, 1);
      const admission = await this.auth
        .admit(tenant, req)
        .catch((error: unknown): CollabAdmission => {
          this.logger.error(
            `[${tenant}] Admission failed: ${error instanceof Error ? error.message : 'unknown error'}`
          );
          return { ok: false, code: CloseCode.InternalError };
        })
        .finally(() => {
          this.rooms.admitting--;
          adjust(this.rooms.tenantAdmissions, tenant, -1);
        });

      if (
        !admission.ok &&
        admission.code !== CloseCode.InternalError &&
        admission.code !== COLLAB_TICKET_EXPIRED
      ) {
        adjust(this.rooms.addressFailures, address, 1);
      }

      if (client.readyState !== OPEN || refused) {
        return;
      }

      if (!admission.ok) {
        return refuse(admission.code);
      }

      const { room, identity, expiresAt } = admission;

      const joining: CollabConnection = {
        socket: client,
        tenant,
        room,
        identity,
        renew: ticket => void renew(ticket),
      };
      hub = room === COLLAB_ONLINE_ROOM ? this.online : this.rooms;
      const code = hub.join(joining);

      if (code !== undefined) {
        return refuse(code);
      }

      conn = joining;
      expireAt(expiresAt);
      pending.splice(0).forEach(data => hub.receive(joining, data));

      ping = setInterval(() => {
        if (!alive) {
          return client.terminate();
        }

        alive = false;
        client.ping();
      }, CollabTimings.ping);
    };

    void start();
  }

  private failures(address: string) {
    const now = Date.now();

    if (now - this.rooms.addressFailuresSince >= CollabTimings.failureWindow) {
      this.rooms.addressFailures.clear();
      this.rooms.addressFailuresSince = now;
    }

    return count(this.rooms.addressFailures, address);
  }
}
