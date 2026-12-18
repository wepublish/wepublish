import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaClient } from '@prisma/client';

/** Expired rows are already ignored on read; this only keeps the table small. Safe on every replica. */
@Injectable()
export class McpArtifactCleanup {
  constructor(private prisma: PrismaClient) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM, { name: 'mcpArtifactCleanup' })
  async removeExpired() {
    await this.prisma.mcpOAuthArtifact.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
  }
}
