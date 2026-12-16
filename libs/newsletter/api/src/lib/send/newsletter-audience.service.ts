import { Injectable } from '@nestjs/common';
import {
  EmailQualityLevel,
  NewsletterRampState,
  NewsletterSendStatus,
  NewsletterSkipReason,
  PrismaClient,
} from '@prisma/client';
import { isEligibleForNewsletterList } from '@wepublish/membership/api';
import {
  matchesPlaceholderEmail,
  parsePlaceholderEmailPatterns,
  PLACEHOLDER_EMAIL_PATTERNS_SETTING,
} from '@wepublish/utils/api';

const PAGE = 1000;
const SOFT_BOUNCE_SKIP_MS = 30 * 24 * 60 * 60_000;

export type AudienceReader = {
  /** The subscriber row. */
  id: string;
  userId: string;
  /** Lowercased. */
  email: string;
  /** Why the send would skip this reader; null: it sends. */
  skipReason: NewsletterSkipReason | null;
};

type List = {
  id: string;
  rampState: NewsletterRampState;
  requiresSubscription: boolean;
  anyMemberPlan: boolean;
  memberPlans: { memberPlanId: string }[];
};

type Reader = {
  id: string;
  userId: string;
  user: {
    email: string;
    emailQuality: { level: EmailQualityLevel; email: string } | null;
  };
};

/**
 * Who a send to a list reaches (§6.4): the confirmed, eligible readers of
 * active accounts, each with the reason the send would skip them. The
 * prepare job writes its rows from it, and the send dialog counts with it,
 * so the two never disagree. A second reader of one address is left to the
 * rows' unique index; `count` folds it in by address.
 */
@Injectable()
export class NewsletterAudienceService {
  constructor(private prisma: PrismaClient) {}

  /** The audience in pages of user-id order. */
  async *pages(listId: string): AsyncGenerator<AudienceReader[]> {
    const list = await this.prisma.newsletterList.findUniqueOrThrow({
      where: { id: listId },
      select: {
        id: true,
        rampState: true,
        requiresSubscription: true,
        anyMemberPlan: true,
        memberPlans: { select: { memberPlanId: true } },
      },
    });
    const patterns = parsePlaceholderEmailPatterns(
      (
        await this.prisma.setting.findUnique({
          where: { name: PLACEHOLDER_EMAIL_PATTERNS_SETTING },
        })
      )?.value
    );

    let after: string | undefined;

    for (;;) {
      const readers: Reader[] = await this.prisma.newsletterSubscriber.findMany(
        {
          where: {
            listId: list.id,
            confirmedAt: { not: null },
            unsubscribedAt: null,
            ...(list.rampState === NewsletterRampState.ramping ?
              { rampedAt: { not: null } }
            : {}),
            user: { active: true, email: { not: '' } },
            ...(after ? { userId: { gt: after } } : {}),
          },
          orderBy: { userId: 'asc' },
          take: PAGE,
          select: {
            id: true,
            userId: true,
            user: {
              select: {
                email: true,
                emailQuality: { select: { level: true, email: true } },
              },
            },
          },
        }
      );

      if (!readers.length) {
        return;
      }

      after = readers[readers.length - 1].userId;

      const eligible = await this.eligible(list, readers);
      const page = readers.filter(reader => eligible.has(reader.userId));
      const softBouncing = await this.softBouncing(
        page.map(reader => reader.userId),
        new Date()
      );

      yield page.map(reader => {
        const email = reader.user.email.toLowerCase();

        return {
          id: reader.id,
          userId: reader.userId,
          email,
          skipReason: skipReasonOf(reader, email, patterns, softBouncing),
        };
      });
    }
  }

  /** What the send dialog shows: recipients after every skip, by address. */
  async count(listId: string) {
    const addresses = new Set<string>();
    let skipped = 0;

    for await (const page of this.pages(listId)) {
      for (const reader of page) {
        if (reader.skipReason || addresses.has(reader.email)) {
          skipped++;
        } else {
          addresses.add(reader.email);
        }
      }
    }

    return { recipients: addresses.size, skipped };
  }

  /**
   * Mails of other running sends not handed over yet: they share the one
   * limiter (§6.3), so a new send starts behind them. A paused send holds
   * its mails back and does not count.
   */
  async queuedAhead(campaignId: string) {
    return this.prisma.newsletterDelivery.count({
      where: {
        state: 'pending',
        campaignId: { not: campaignId },
        campaign: { sendStatus: NewsletterSendStatus.sending },
      },
    });
  }

  private async eligible(list: List, readers: Reader[]) {
    const userIds = readers.map(reader => reader.userId);

    if (!list.requiresSubscription) {
      return new Set(userIds);
    }

    const subscriptions = await this.prisma.subscription.findMany({
      where: { userID: { in: userIds }, confirmed: true },
      select: {
        userID: true,
        memberPlanID: true,
        confirmed: true,
        startsAt: true,
        paidUntil: true,
        paymentMethod: { select: { gracePeriod: true } },
      },
    });
    const rule = {
      requiresSubscription: true,
      anyMemberPlan: list.anyMemberPlan,
      memberPlanIds: list.memberPlans.map(plan => plan.memberPlanId),
    };

    return new Set(
      userIds.filter(userId =>
        isEligibleForNewsletterList(
          rule,
          subscriptions
            .filter(subscription => subscription.userID === userId)
            .map(subscription => ({
              ...subscription,
              gracePeriod: subscription.paymentMethod.gracePeriod,
            }))
        )
      )
    );
  }

  /**
   * The users whose last three newsletter mails to their current address
   * all soft-bounced without a delivery or a hard bounce, the latest less
   * than 30 days ago (§6.8). Only `sent` rows count.
   */
  private async softBouncing(userIds: string[], now: Date) {
    if (!userIds.length) {
      return new Set<string>();
    }

    const rows = await this.prisma.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM (
        SELECT d."userId", d."softBouncedAt", d."deliveredAt", d."bouncedAt",
               row_number() OVER (
                 PARTITION BY d."userId" ORDER BY d."sentAt" DESC NULLS LAST
               ) AS n
        FROM newsletter_deliveries d
        JOIN users u ON u.id = d."userId"
        WHERE d."userId" = ANY(${userIds})
          AND d.state = 'sent'
          AND d.email = lower(u.email)
      ) recent
      WHERE n <= 3
      GROUP BY "userId"
      HAVING count(*) = 3
         AND bool_and("softBouncedAt" IS NOT NULL
                      AND "deliveredAt" IS NULL
                      AND "bouncedAt" IS NULL)
         AND max("softBouncedAt") > ${new Date(now.getTime() - SOFT_BOUNCE_SKIP_MS)}`;

    return new Set(rows.map(row => row.userId));
  }
}

function skipReasonOf(
  reader: Reader,
  email: string,
  patterns: string[],
  softBouncing: Set<string>
): NewsletterSkipReason | null {
  const quality = reader.user.emailQuality;

  if (
    quality?.level === EmailQualityLevel.dead &&
    quality.email.toLowerCase() === email
  ) {
    return NewsletterSkipReason.deadAddress;
  }

  if (matchesPlaceholderEmail(email, patterns)) {
    return NewsletterSkipReason.placeholderAddress;
  }

  if (softBouncing.has(reader.userId)) {
    return NewsletterSkipReason.repeatedSoftBounce;
  }

  return null;
}
