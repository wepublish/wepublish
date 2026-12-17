import { Injectable, Optional } from '@nestjs/common';
import { McpAccess, McpOAuthArtifact, PrismaClient } from '@prisma/client';
import { grantEnd, McpAccountService } from '../accounts/mcp-account.service';
import { accessOf } from '../mcp.config';
import { McpConnection } from './mcp-client.model';

type GrantPayload = { resources?: Record<string, string> };

const accessOfGrant = ({ payload }: McpOAuthArtifact) =>
  accessOf(
    Object.values((payload as GrantPayload | null)?.resources ?? {}).flatMap(
      scope => scope.split(' ')
    )
  ) ?? McpAccess.read;

@Injectable()
export class McpConnectionService {
  constructor(
    private prisma: PrismaClient,
    @Optional() private accounts?: McpAccountService
  ) {}

  async list(accountId?: string): Promise<McpConnection[]> {
    const owner = accountId === undefined ? {} : { accountId };
    const grants = await this.prisma.mcpOAuthArtifact.findMany({
      where: { ...owner, model: 'Grant', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    const [running, users, clients, refreshes] = await Promise.all([
      this.accounts?.running(grants) ?? grants.map(({ stamp }) => !!stamp),
      this.prisma.user.findMany({
        where: { id: { in: grants.map(grant => grant.accountId ?? '') } },
      }),
      this.prisma.mcpClient.findMany({
        where: { clientId: { in: grants.map(grant => grant.clientId ?? '') } },
      }),
      this.prisma.mcpOAuthArtifact.groupBy({
        by: ['accountId', 'clientId'],
        where: { ...owner, model: 'RefreshToken' },
        _max: { createdAt: true },
      }),
    ]);

    return grants
      .filter((_, index) => running[index])
      .flatMap(grant => {
        const user = users.find(({ id }) => id === grant.accountId);
        const client = clients.find(
          ({ clientId }) => clientId === grant.clientId
        );
        const refreshed = refreshes.find(
          ({ accountId, clientId }) =>
            accountId === grant.accountId && clientId === grant.clientId
        );

        return user && client && refreshed?._max.createdAt ?
            [
              {
                id: grant.idHash,
                clientId: client.clientId,
                clientName: client.name,
                clientPausedAt: client.pausedAt,
                access: accessOfGrant(grant),
                privacyMode:
                  client.enforcePrivacyMode || grant.privacyMode !== false,
                userName: [user.firstName, user.name].filter(Boolean).join(' '),
                userEmail: user.email,
                createdAt: grant.createdAt,
                expiresAt: grantEnd(grant, user),
                lastUsedAt: refreshed._max.createdAt,
              },
            ]
          : [];
      });
  }

  async end(id: string, accountId?: string): Promise<boolean> {
    const grant = await this.prisma.mcpOAuthArtifact.findUnique({
      where: { model_idHash: { model: 'Grant', idHash: id } },
    });

    if (
      !grant?.accountId ||
      !grant.clientId ||
      (accountId !== undefined && grant.accountId !== accountId)
    ) {
      return false;
    }

    await this.prisma.mcpOAuthArtifact.deleteMany({
      where: { accountId: grant.accountId, clientId: grant.clientId },
    });

    return true;
  }
}
