import { Injectable } from '@nestjs/common';
import { NewsletterSkipReason, Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

/** The breakdown per domain shows the largest ones only. */
const DOMAINS_SHOWN = 25;

/** Rows `sent` without a bounce or a block: every rate's denominator (§6.9). */
const DELIVERED = Prisma.sql`(state = 'sent' AND "bouncedAt" IS NULL AND "blockedAt" IS NULL)`;
const SOFT_BOUNCED = Prisma.sql`("softBouncedAt" IS NOT NULL AND "deliveredAt" IS NULL AND "bouncedAt" IS NULL)`;

export interface Engagement {
  uniqueHumanOpens: number;
  machineOpens: number;
  uniqueClicks: number;
  /** The denominator of the engagement rates. */
  delivered: number;
}

export interface LinkStats {
  position: number;
  url: string;
  label: string | null;
  clicks: number;
  uniqueClicks: number;
}

export interface HourStats {
  /** Hours since the send started, 0 to 71. */
  hour: number;
  opens: number;
  clicks: number;
}

export interface DomainStats {
  domain: string;
  recipients: number;
  delivered: number;
  hardBounced: number;
  blocked: number;
  softBounced: number;
  uniqueHumanOpens: number;
  uniqueClicks: number;
}

type DomainEngagement = Pick<
  DomainStats,
  'domain' | 'uniqueHumanOpens' | 'uniqueClicks'
>;

interface Counts extends Engagement {
  recipients: number;
  skipped: number;
  inFlight: number;
  sent: number;
  failed: number;
  unknown: number;
  hardBounced: number;
  blocked: number;
  softBounced: number;
  confirmedByRelay: number;
  unsubscribed: number;
  complained: number;
}

export interface StatsReport extends Omit<Counts, 'delivered'> {
  rolledUp: boolean;
  /** Live, from the rows. After the roll-up the rates use the frozen count. */
  delivered: number;
  skippedByReason: { reason: NewsletterSkipReason; count: number }[];
  hardBounceRate: number | null;
  openRate: number | null;
  clickThroughRate: number | null;
  clickToOpenRate: number | null;
  unsubscribeRate: number | null;
  complaintRate: number | null;
  perLink: LinkStats[];
  hourly: HourStats[];
  perDomain: DomainStats[];
}

const rate = (part: number, whole: number) => (whole ? part / whole : null);

/**
 * The campaign report (§6.9). Outcome figures always come from the delivery
 * rows, which keep them for as long as the campaign exists. Engagement comes
 * from the rows and raw events until the roll-up, and from
 * `NewsletterCampaignStats` after it, its rates over the delivered count
 * frozen with it: a late bounce cannot push them past 100 %.
 */
@Injectable()
export class NewsletterStatsService {
  constructor(private prisma: PrismaClient) {}

  async report(campaignId: string): Promise<StatsReport> {
    const [counts, skippedByReason, links, stats] = await Promise.all([
      this.counts(this.prisma, campaignId),
      this.prisma.newsletterDelivery.groupBy({
        by: ['skipReason'],
        where: { campaignId, state: 'skipped' },
        _count: { _all: true },
        orderBy: { skipReason: 'asc' },
      }),
      this.prisma.newsletterLink.findMany({
        where: { campaignId },
        orderBy: { position: 'asc' },
        select: { position: true, url: true, label: true },
      }),
      this.prisma.newsletterCampaignStats.findUnique({ where: { campaignId } }),
    ]);

    const engagement: Engagement =
      stats ? (stats.engagement as unknown as Engagement) : counts;
    const clicksByLink = new Map(
      (stats ?
        (stats.perLink as unknown as LinkStats[])
      : await this.perLink(this.prisma, campaignId)
      ).map(link => [link.position, link])
    );
    const domainEngagement =
      stats ? (stats.perDomain as unknown as DomainEngagement[]) : null;
    const engagementOf = new Map(
      domainEngagement?.map(domain => [domain.domain, domain])
    );

    return {
      ...counts,
      ...engagement,
      delivered: counts.delivered,
      rolledUp: !!stats,
      skippedByReason: skippedByReason.flatMap(group =>
        group.skipReason ?
          [{ reason: group.skipReason, count: group._count._all }]
        : []
      ),
      hardBounceRate: rate(counts.hardBounced, counts.recipients),
      openRate: rate(engagement.uniqueHumanOpens, engagement.delivered),
      clickThroughRate: rate(engagement.uniqueClicks, engagement.delivered),
      clickToOpenRate: rate(
        engagement.uniqueClicks,
        engagement.uniqueHumanOpens
      ),
      unsubscribeRate: rate(counts.unsubscribed, counts.delivered),
      complaintRate: rate(counts.complained, counts.delivered),
      perLink: links.map(link => ({
        ...link,
        clicks: clicksByLink.get(link.position)?.clicks ?? 0,
        uniqueClicks: clicksByLink.get(link.position)?.uniqueClicks ?? 0,
      })),
      hourly:
        stats ?
          (stats.hourly as unknown as HourStats[])
        : await this.hourly(this.prisma, campaignId),
      perDomain: (
        await this.perDomain(this.prisma, campaignId, DOMAINS_SHOWN)
      ).map(domain =>
        domainEngagement ?
          {
            ...domain,
            uniqueHumanOpens:
              engagementOf.get(domain.domain)?.uniqueHumanOpens ?? 0,
            uniqueClicks: engagementOf.get(domain.domain)?.uniqueClicks ?? 0,
          }
        : domain
      ),
    };
  }

  /** For the campaign list: one counting query per campaign, no breakdowns. */
  async summary(campaignId: string) {
    const [counts, stats] = await Promise.all([
      this.counts(this.prisma, campaignId),
      this.prisma.newsletterCampaignStats.findUnique({
        where: { campaignId },
        select: { engagement: true },
      }),
    ]);
    const engagement: Engagement =
      stats ? (stats.engagement as unknown as Engagement) : counts;

    return {
      recipients: counts.recipients,
      delivered: counts.delivered,
      openRate: rate(engagement.uniqueHumanOpens, engagement.delivered),
      clickThroughRate: rate(engagement.uniqueClicks, engagement.delivered),
    };
  }

  /**
   * The roll-up (§6.9): stats written, `rolledUpAt` set and the raw events
   * deleted in one transaction that holds the campaign row. Every event write
   * reads `rolledUpAt` under `FOR SHARE` first, so none lands afterwards.
   * `rolledUpAt` is written in SQL: the campaign's `modifiedAt`, which orders
   * the editor's list, stays as it was.
   */
  async rollUp(campaignId: string): Promise<boolean> {
    return this.prisma.$transaction(
      async tx => {
        const [campaign] = await tx.$queryRaw<{ rolledUpAt: Date | null }[]>`
          SELECT "rolledUpAt" FROM newsletter_campaigns
          WHERE id = ${campaignId} FOR UPDATE`;

        if (!campaign || campaign.rolledUpAt) {
          return false;
        }

        const counts = await this.counts(tx, campaignId);
        const engagement: Engagement = {
          uniqueHumanOpens: counts.uniqueHumanOpens,
          machineOpens: counts.machineOpens,
          uniqueClicks: counts.uniqueClicks,
          delivered: counts.delivered,
        };
        const perDomain: DomainEngagement[] = (
          await this.perDomain(tx, campaignId, null)
        ).map(({ domain, uniqueHumanOpens, uniqueClicks }) => ({
          domain,
          uniqueHumanOpens,
          uniqueClicks,
        }));

        await tx.newsletterCampaignStats.create({
          data: {
            campaignId,
            engagement: engagement as unknown as Prisma.InputJsonValue,
            perLink: (await this.perLink(
              tx,
              campaignId
            )) as unknown as Prisma.InputJsonValue,
            perDomain: perDomain as unknown as Prisma.InputJsonValue,
            hourly: (await this.hourly(
              tx,
              campaignId
            )) as unknown as Prisma.InputJsonValue,
          },
        });
        await tx.$executeRaw`
          UPDATE newsletter_campaigns SET "rolledUpAt" = now() WHERE id = ${campaignId}`;
        await tx.$executeRaw`
          DELETE FROM newsletter_events
          WHERE "deliveryId" IN (
            SELECT id FROM newsletter_deliveries WHERE "campaignId" = ${campaignId}
          )`;

        return true;
      },
      { timeout: 120_000 }
    );
  }

  private async counts(db: Db, campaignId: string): Promise<Counts> {
    const [counts] = await db.$queryRaw<Counts[]>`
      SELECT
        count(*) FILTER (WHERE state <> 'skipped')::int AS recipients,
        count(*) FILTER (WHERE state = 'skipped')::int AS skipped,
        count(*) FILTER (WHERE state IN ('pending', 'sending'))::int AS "inFlight",
        count(*) FILTER (WHERE state = 'sent')::int AS sent,
        count(*) FILTER (WHERE state = 'failed')::int AS failed,
        count(*) FILTER (WHERE state = 'unknown')::int AS unknown,
        count(*) FILTER (WHERE "bouncedAt" IS NOT NULL)::int AS "hardBounced",
        count(*) FILTER (WHERE "blockedAt" IS NOT NULL)::int AS blocked,
        count(*) FILTER (WHERE ${SOFT_BOUNCED})::int AS "softBounced",
        count(*) FILTER (WHERE ${DELIVERED})::int AS delivered,
        count(*) FILTER (WHERE "deliveredAt" IS NOT NULL)::int AS "confirmedByRelay",
        count(*) FILTER (
          WHERE ${DELIVERED} AND "firstHumanOpenAt" IS NOT NULL
        )::int AS "uniqueHumanOpens",
        count(*) FILTER (
          WHERE ${DELIVERED} AND "firstOpenAt" IS NOT NULL AND "firstHumanOpenAt" IS NULL
        )::int AS "machineOpens",
        count(*) FILTER (
          WHERE ${DELIVERED} AND "firstClickAt" IS NOT NULL
        )::int AS "uniqueClicks",
        count(*) FILTER (
          WHERE ${DELIVERED} AND "unsubscribedAt" IS NOT NULL
        )::int AS unsubscribed,
        count(*) FILTER (
          WHERE ${DELIVERED} AND "complainedAt" IS NOT NULL
        )::int AS complained
      FROM newsletter_deliveries
      WHERE "campaignId" = ${campaignId}`;

    return counts;
  }

  /** Human clicks per stored link; the honeypot has no row. */
  private async perLink(db: Db, campaignId: string): Promise<LinkStats[]> {
    return db.$queryRaw<LinkStats[]>`
      SELECT l.position, l.url, l.label,
        count(e.id)::int AS clicks,
        count(DISTINCT e."deliveryId")::int AS "uniqueClicks"
      FROM newsletter_links l
      LEFT JOIN newsletter_events e
        ON e."linkPosition" = l.position
        AND e.type = 'click'
        AND e.verdict = 'likelyHuman'
        AND e."deliveryId" IN (
          SELECT id FROM newsletter_deliveries WHERE "campaignId" = ${campaignId}
        )
      WHERE l."campaignId" = ${campaignId}
      GROUP BY l.position, l.url, l.label
      ORDER BY l.position`;
  }

  /** Human opens and clicks per hour over the first 72 hours of the send. */
  private async hourly(db: Db, campaignId: string): Promise<HourStats[]> {
    return db.$queryRaw<HourStats[]>`
      SELECT
        floor(extract(epoch FROM e."occurredAt" - c."startedAt") / 3600)::int AS hour,
        count(*) FILTER (WHERE e.type = 'open')::int AS opens,
        count(*) FILTER (WHERE e.type = 'click')::int AS clicks
      FROM newsletter_events e
      JOIN newsletter_deliveries d ON d.id = e."deliveryId"
      JOIN newsletter_campaigns c ON c.id = d."campaignId"
      WHERE d."campaignId" = ${campaignId}
        AND e.verdict = 'likelyHuman'
        AND e.type IN ('open', 'click')
        AND e."occurredAt" >= c."startedAt"
        AND e."occurredAt" < c."startedAt" + interval '72 hours'
      GROUP BY 1
      ORDER BY 1`;
  }

  /** `limit` null: every domain, for the roll-up. */
  private async perDomain(
    db: Db,
    campaignId: string,
    limit: number | null
  ): Promise<DomainStats[]> {
    return db.$queryRaw<DomainStats[]>`
      SELECT
        split_part(email, '@', 2) AS domain,
        count(*)::int AS recipients,
        count(*) FILTER (WHERE ${DELIVERED})::int AS delivered,
        count(*) FILTER (WHERE "bouncedAt" IS NOT NULL)::int AS "hardBounced",
        count(*) FILTER (WHERE "blockedAt" IS NOT NULL)::int AS blocked,
        count(*) FILTER (WHERE ${SOFT_BOUNCED})::int AS "softBounced",
        count(*) FILTER (
          WHERE ${DELIVERED} AND "firstHumanOpenAt" IS NOT NULL
        )::int AS "uniqueHumanOpens",
        count(*) FILTER (
          WHERE ${DELIVERED} AND "firstClickAt" IS NOT NULL
        )::int AS "uniqueClicks"
      FROM newsletter_deliveries
      WHERE "campaignId" = ${campaignId} AND state <> 'skipped'
      GROUP BY 1
      ORDER BY recipients DESC, domain ASC
      ${limit === null ? Prisma.empty : Prisma.sql`LIMIT ${limit}`}`;
  }
}
