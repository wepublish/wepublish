import { Logger } from '@nestjs/common';
import { IncomingMessage } from 'http';
import { BlockList, isIP } from 'net';
import { OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import {
  COLLAB_FRAME_BYTES,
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
  CollabRooms,
  CollabSocket,
} from './collab-rooms.service';
import { CollabApi } from './collab-api';
import { CollabOnline } from './collab-online.service';
import { CLOSE_GRACE, RoutedRequest } from './collab-ws-adapter';
import {
  CloseCode,
  COLLAB_LEGACY_PROTOCOL,
  COLLAB_PROTOCOL,
} from './close-codes';
import { adjust, count } from './counts';

const OPEN = 1;

export const CollabGatewayLimits = {
  pendingBytes: 64 * 1024,
  unadmittedSockets: 100,
  pendingAdmissionsPerTenant: 25,
  failedAdmissionsPerAddress: 30,
  trackedAddresses: 10_000,
  maxPayload: COLLAB_FRAME_BYTES,
} as const;

export const CollabTimings = {
  ping: 30_000,
  failureWindow: 60_000,
  closeGrace: CLOSE_GRACE,
} as const;

const OTHER_ADDRESSES = '*';

const cloudflare = new BlockList();
[
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
].forEach(range => {
  const [address, prefix] = range.split('/');
  cloudflare.addSubnet(address, Number(prefix), 'ipv4');
});
[
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
].forEach(range => {
  const [address, prefix] = range.split('/');
  cloudflare.addSubnet(address, Number(prefix), 'ipv6');
});

const plainAddress = (value: unknown) => {
  const address =
    typeof value === 'string' ? value.trim().replace(/^::ffff:/i, '') : '';

  return isIP(address) ? address : undefined;
};

const fromCloudflare = (address: string) =>
  cloudflare.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

export const clientAddress = (req: IncomingMessage) => {
  const hop =
    plainAddress(
      String(req.headers['x-forwarded-for'] ?? '')
        .split(',')
        .at(-1)
    ) ??
    plainAddress(req.socket.remoteAddress) ??
    '';
  const visitor = plainAddress(req.headers['cf-connecting-ip']);

  return visitor && hop && fromCloudflare(hop) ? visitor : hop;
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
  maxPayload: CollabGatewayLimits.maxPayload,
  closeTimeout: CollabTimings.closeGrace,
  handleProtocols: (protocols: Set<string>) =>
    [COLLAB_PROTOCOL, COLLAB_LEGACY_PROTOCOL].find(protocol =>
      protocols.has(protocol)
    ) ?? false,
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
    if (this.rooms.unadmitted >= CollabGatewayLimits.unadmittedSockets) {
      return client.terminate();
    }

    const tenant = req.params?.['tenant'] ?? '';
    const address = this.addressKey(clientAddress(req));
    let unadmitted = true;
    this.rooms.unadmitted++;

    const admitted = () => {
      if (unadmitted) {
        unadmitted = false;
        this.rooms.unadmitted--;
      }
    };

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
      admitted();
      clearTimeout(expiry);
      clearInterval(ping);

      if (conn) {
        hub.leave(conn);
      }
    });

    if (!this.api.url(tenant)) {
      return refuse(CloseCode.NotFound);
    }

    if (
      count(this.rooms.addressFailures, address) >=
        CollabGatewayLimits.failedAdmissionsPerAddress ||
      count(this.rooms.tenantAdmissions, tenant) >=
        CollabGatewayLimits.pendingAdmissionsPerTenant
    ) {
      return refuse(CloseCode.TryAgainLater);
    }

    const start = async () => {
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
      admitted();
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

  private addressKey(address: string) {
    const now = Date.now();
    const failures = this.rooms.addressFailures;

    if (now - this.rooms.addressFailuresSince >= CollabTimings.failureWindow) {
      failures.clear();
      this.rooms.addressFailuresSince = now;
    }

    return (
        failures.has(address) ||
          failures.size < CollabGatewayLimits.trackedAddresses
      ) ?
        address
      : OTHER_ADDRESSES;
  }
}
