import { CronExpression } from '@nestjs/schedule';
import { memoryPrisma } from '../testing/memory-prisma';
import { McpArtifactCleanup } from './mcp-artifact-cleanup';

describe('McpArtifactCleanup', () => {
  it('removes what expired and nothing that still runs', async () => {
    const prisma = memoryPrisma();

    for (const [idHash, expiresInMs] of [
      ['expired', -1_000],
      ['running', 60_000],
    ] as const) {
      await prisma.mcpOAuthArtifact.create({
        data: {
          model: 'Grant',
          idHash,
          expiresAt: new Date(Date.now() + expiresInMs),
        },
      });
    }

    await new McpArtifactCleanup(prisma as never).removeExpired();

    expect(prisma.mcpOAuthArtifact.rows.map(({ idHash }) => idHash)).toEqual([
      'running',
    ]);
  });

  it('runs every hour', () => {
    expect(
      Reflect.getMetadata(
        'SCHEDULE_CRON_OPTIONS',
        McpArtifactCleanup.prototype.removeExpired
      )
    ).toMatchObject({ cronTime: CronExpression.EVERY_HOUR });
  });
});
