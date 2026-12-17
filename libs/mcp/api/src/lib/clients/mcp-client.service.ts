import { Injectable, NotFoundException } from '@nestjs/common';
import { McpAccess, McpClient, PrismaClient } from '@prisma/client';
import { verify } from '@node-rs/argon2';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { sha256 } from '../oauth/oauth-adapter';

export class InvalidRedirectUriError extends Error {
  constructor(reason: string) {
    super(`Invalid redirect URI: ${reason}`);
  }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export const isLoopbackHttp = (value: string) => {
  const url = URL.parse(value);

  return url?.protocol === 'http:' && LOOPBACK.has(url.hostname);
};

const hashClientSecret = (secret: string) => `sha256:${sha256(secret)}`;

export async function verifyClientSecret(secretHash: string, secret: string) {
  if (secretHash.startsWith('$argon2')) {
    return verify(secretHash, secret).catch(() => false);
  }

  const stored = Buffer.from(secretHash);
  const given = Buffer.from(hashClientSecret(secret));

  return stored.length === given.length && timingSafeEqual(stored, given);
}

function assertRedirectUri(value: string) {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new InvalidRedirectUriError('not an absolute URL');
  }

  if (url.hash || value.includes('#')) {
    throw new InvalidRedirectUriError('must not contain a fragment');
  }

  if (value.includes('*')) {
    throw new InvalidRedirectUriError('wildcards are not allowed');
  }

  if (url.protocol !== 'https:' && !isLoopbackHttp(value)) {
    throw new InvalidRedirectUriError(
      'must use https (plain http only for localhost)'
    );
  }
}

@Injectable()
export class McpClientService {
  constructor(private prisma: PrismaClient) {}

  /** The secret is returned here once and never again. */
  async create(
    {
      name,
      redirectUri,
      maxAccess,
      enforcePrivacyMode,
    }: {
      name: string;
      redirectUri: string;
      maxAccess: McpAccess;
      enforcePrivacyMode: boolean;
    },
    createdById: string
  ): Promise<{ client: McpClient; secret: string }> {
    const uri = redirectUri.trim();
    assertRedirectUri(uri);

    const secret = randomBytes(32).toString('base64url');
    const client = await this.prisma.mcpClient.create({
      data: {
        name: name.trim(),
        clientId: `mcp_${randomBytes(16).toString('base64url')}`,
        secretHash: hashClientSecret(secret),
        redirectUri: uri,
        maxAccess,
        enforcePrivacyMode,
        createdById,
      },
    });

    return { client, secret };
  }

  async list(): Promise<McpClient[]> {
    return this.prisma.mcpClient.findMany({ orderBy: { createdAt: 'desc' } });
  }

  private change(
    id: string,
    data: { enforcePrivacyMode?: boolean; pausedAt?: null }
  ): Promise<McpClient> {
    return this.prisma.mcpClient
      .update({ where: { id, revokedAt: null }, data })
      .catch(error => {
        throw error?.code === 'P2025' ?
            new NotFoundException(`MCP client with id ${id} not found`)
          : error;
      });
  }

  async update(
    id: string,
    data: { enforcePrivacyMode: boolean }
  ): Promise<McpClient> {
    const client = await this.change(id, data);

    if (client.enforcePrivacyMode) {
      await this.prisma.mcpOAuthArtifact.updateMany({
        where: { clientId: client.clientId, privacyMode: false },
        data: { privacyMode: true },
      });
    }

    return client;
  }

  async pause(id: string): Promise<McpClient> {
    await this.prisma.mcpClient.updateMany({
      where: { id, revokedAt: null, pausedAt: null },
      data: { pausedAt: new Date() },
    });

    const client = await this.prisma.mcpClient.findFirst({
      where: { id, revokedAt: null },
    });

    if (!client) {
      throw new NotFoundException(`MCP client with id ${id} not found`);
    }

    return client;
  }

  resume(id: string): Promise<McpClient> {
    return this.change(id, { pausedAt: null });
  }

  async pauseAll(): Promise<number> {
    const { count } = await this.prisma.mcpClient.updateMany({
      where: { revokedAt: null, pausedAt: null },
      data: { pausedAt: new Date() },
    });

    return count;
  }

  async resumeAll(): Promise<number> {
    const { count } = await this.prisma.mcpClient.updateMany({
      where: { revokedAt: null, pausedAt: { not: null } },
      data: { pausedAt: null },
    });

    return count;
  }

  /** Stops the client at once: its grants and tokens are deleted, not just left to expire. */
  async revoke(id: string): Promise<McpClient> {
    await this.prisma.mcpClient.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    const client = await this.prisma.mcpClient.findUniqueOrThrow({
      where: { id },
    });

    await this.prisma.mcpOAuthArtifact.deleteMany({
      where: { clientId: client.clientId },
    });

    return client;
  }
}
