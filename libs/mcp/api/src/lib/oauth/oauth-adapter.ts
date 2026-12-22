import { createHash } from 'node:crypto';
import { McpClient, Prisma, PrismaClient } from '@prisma/client';
import {
  errors,
  type Adapter,
  type AdapterPayload,
  type ClientMetadata,
} from 'oidc-provider';

export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('base64url');

/** What the adapter keeps out of the database: the raw id, and the browser session id an interaction carries. */
function storable(payload: AdapterPayload): Prisma.InputJsonObject {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { jti, session, ...rest } = payload as AdapterPayload & {
    session?: Record<string, unknown>;
  };

  if (session) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { cookie, ...withoutCookie } = session;
    return {
      ...rest,
      session: withoutCookie,
    } as unknown as Prisma.InputJsonObject;
  }

  return rest as Prisma.InputJsonObject;
}

const text = (value: unknown) => (typeof value === 'string' ? value : null);

/**
 * oidc-provider's storage on Prisma. For opaque tokens the provider's id *is*
 * the token, so rows are keyed by its SHA-256 and the id itself is dropped
 * from the payload and handed back on `find`. Tokens are 256-bit random
 * values: a plain hash is enough, and unlike argon2 it can be looked up.
 *
 * `findByUid` cannot give the raw session id back, so the provider makes up a
 * new one; it only reads such a session (oidc-provider 9.16), which is fine.
 */
export function createOAuthAdapter(
  prisma: PrismaClient,
  clientMetadata: (row: McpClient) => ClientMetadata
): new (name: string) => Adapter {
  const rows = prisma.mcpOAuthArtifact;

  return class PrismaOAuthAdapter implements Adapter {
    constructor(private name: string) {}

    private key(id: string) {
      return { model_idHash: { model: this.name, idHash: sha256(id) } };
    }

    async upsert(id: string, payload: AdapterPayload, expiresIn: number) {
      const columns = {
        payload: storable(payload),
        grantId: text(payload.grantId),
        accountId: text(payload.accountId),
        clientId: text(payload.clientId),
        uid: text(payload.uid),
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      };

      await rows.upsert({
        where: this.key(id),
        create: { model: this.name, idHash: sha256(id), ...columns },
        update: columns,
      });
    }

    async find(id: string): Promise<AdapterPayload | undefined> {
      if (this.name === 'Client') {
        if (id.includes('\0')) {
          return undefined;
        }

        const client = await prisma.mcpClient.findUnique({
          where: { clientId: id },
        });

        return client && !client.revokedAt ? clientMetadata(client) : undefined;
      }

      const row = await rows.findUnique({ where: this.key(id) });

      if (!row || row.expiresAt <= new Date()) {
        return undefined;
      }

      return {
        ...(row.payload as AdapterPayload),
        jti: id,
        ...(row.consumedAt && {
          consumed: Math.floor(row.consumedAt.getTime() / 1000),
        }),
      };
    }

    async findByUserCode() {
      return undefined;
    }

    async findByUid(uid: string): Promise<AdapterPayload | undefined> {
      const row = await rows.findFirst({
        where: { model: this.name, uid, expiresAt: { gt: new Date() } },
      });

      return row ? (row.payload as AdapterPayload) : undefined;
    }

    async consume(id: string) {
      const { count } = await rows.updateMany({
        where: { model: this.name, idHash: sha256(id), consumedAt: null },
        data: { consumedAt: new Date() },
      });

      if (count !== 1) {
        throw new errors.InvalidGrant(`${this.name} was already consumed`);
      }
    }

    async destroy(id: string) {
      await rows.deleteMany({
        where: { model: this.name, idHash: sha256(id) },
      });
    }

    async revokeByGrantId(grantId: string) {
      await rows.deleteMany({ where: { model: this.name, grantId } });
    }
  };
}
