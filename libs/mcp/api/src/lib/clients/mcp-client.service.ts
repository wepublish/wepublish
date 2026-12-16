import { Injectable } from '@nestjs/common';
import { McpAccess, McpClient, PrismaClient } from '@prisma/client';
import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';

export class InvalidRedirectUriError extends Error {
  constructor(reason: string) {
    super(`Invalid redirect URI: ${reason}`);
  }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Hashed like API keys: argon2id with the library's defaults. */
export const hashClientSecret = (secret: string) => hash(secret);

export const verifyClientSecret = (secretHash: string, secret: string) =>
  verify(secretHash, secret).catch(() => false);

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

  const secure =
    url.protocol === 'https:' ||
    (url.protocol === 'http:' && LOOPBACK.has(url.hostname));

  if (!secure) {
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
    }: { name: string; redirectUri: string; maxAccess: McpAccess },
    createdById: string
  ): Promise<{ client: McpClient; secret: string }> {
    const uri = redirectUri.trim();
    assertRedirectUri(uri);

    const secret = randomBytes(32).toString('base64url');
    const client = await this.prisma.mcpClient.create({
      data: {
        name: name.trim(),
        clientId: `mcp_${randomBytes(16).toString('base64url')}`,
        secretHash: await hashClientSecret(secret),
        redirectUri: uri,
        maxAccess,
        createdById,
      },
    });

    return { client, secret };
  }

  async list(): Promise<McpClient[]> {
    return this.prisma.mcpClient.findMany({ orderBy: { createdAt: 'desc' } });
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
