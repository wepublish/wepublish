import { Logger } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import { IncomingMessage } from 'http';
import { CollabAdmission, CollabAuthService } from './collab-auth.service';
import {
  CollabConnection,
  CollabLimits,
  CollabRooms,
  CollabSocket,
} from './collab-rooms.service';
import { CloseCode, COLLAB_PROTOCOL } from './close-codes';

const OPEN = 1;
const MAX_TIMEOUT = 2 ** 31 - 1;

export const CollabGatewayLimits = {
  pendingBytes: 256 * 1024,
  pendingAdmissions: 100,
} as const;

export const CollabTimings = {
  recheck: 60_000,
  ping: 30_000,
} as const;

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
  path: '/v1/collab',
  maxPayload: CollabLimits.documentBytes * 2,
  handleProtocols: (protocols: Set<string>) =>
    protocols.has(COLLAB_PROTOCOL) ? COLLAB_PROTOCOL : false,
})
export class CollabGateway implements OnGatewayConnection {
  private readonly logger = new Logger(CollabGateway.name);

  constructor(
    private readonly auth: CollabAuthService,
    private readonly rooms: CollabRooms
  ) {}

  handleConnection(client: CollabClient, req: IncomingMessage) {
    if (this.rooms.admitting >= CollabGatewayLimits.pendingAdmissions) {
      return client.close(CloseCode.TryAgainLater);
    }

    const pending: Buffer[] = [];
    const timers: NodeJS.Timeout[] = [];
    let conn: CollabConnection | undefined;
    let pendingBytes = 0;
    let refused = false;
    let alive = true;

    const refuse = (code: number) => {
      refused = true;
      pending.length = 0;
      client.close(code);
    };

    client.on('message', data => {
      if (conn) {
        return this.rooms.receive(conn, toBytes(data));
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
      timers.forEach(timer => clearTimeout(timer));

      if (conn) {
        this.rooms.leave(conn);
      }
    });

    const start = async () => {
      this.rooms.admitting++;
      const admission = await this.auth
        .admit(req)
        .catch((error: unknown): CollabAdmission => {
          this.logger.error(
            `Admission failed: ${error instanceof Error ? error.message : 'unknown error'}`
          );
          return { ok: false, code: CloseCode.InternalError };
        })
        .finally(() => this.rooms.admitting--);

      if (client.readyState !== OPEN || refused) {
        return;
      }

      if (!admission.ok) {
        return refuse(admission.code);
      }

      const { room, resource, token, identity, expiresAt } = admission;
      const joining = { socket: client, room, identity };
      const code = this.rooms.join(joining);

      if (code !== undefined) {
        return refuse(code);
      }

      conn = joining;
      pending.splice(0).forEach(data => this.rooms.receive(joining, data));

      const remaining = expiresAt ? expiresAt.getTime() - Date.now() : null;

      if (remaining !== null && remaining <= MAX_TIMEOUT) {
        timers.push(
          setTimeout(
            () => client.close(CloseCode.Unauthorized),
            Math.max(remaining, 0)
          )
        );
      }

      timers.push(
        setInterval(async () => {
          const result = await this.auth
            .authorize(token, resource)
            .catch(() => ({
              ok: false as const,
              code: CloseCode.InternalError,
            }));

          if (!result.ok && result.code !== CloseCode.InternalError) {
            client.close(result.code);
          }
        }, CollabTimings.recheck),
        setInterval(() => {
          if (!alive) {
            return client.terminate();
          }

          alive = false;
          client.ping();
        }, CollabTimings.ping)
      );
    };

    void start();
  }
}
