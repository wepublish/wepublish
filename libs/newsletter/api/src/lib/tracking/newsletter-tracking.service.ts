import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  EmailQualityEventSource,
  EmailQualityEventType,
  NewsletterDeliveryState,
  NewsletterEventType,
  NewsletterEventVerdict,
  PrismaClient,
} from '@prisma/client';
import {
  EMAIL_QUALITY_RECORDER,
  EmailQualityRecorder,
} from '@wepublish/mail/api';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NEWSLETTER_TOKENS } from '../tokens/newsletter-tokens.provider';
import { classifyHit, Classification, Hit, ipPrefixOf } from './classify-hit';

/** What the endpoint knows about a request. */
export interface HitRequest {
  method: string;
  ip: string | null;
  userAgent: string | null;
}

const USER_AGENT_MAX = 512;

/**
 * Records opens and clicks (§6.7). One hit is one transaction that locks the
 * campaign row `FOR SHARE` (and reads `rolledUpAt`), then the delivery row
 * `FOR UPDATE`, in the claim's order (§6.4). Only then does it read the
 * delivery's earlier events: hits of one delivery arrive together, and
 * without the lock a scanner's three parallel clicks would each see fewer
 * than three. The counters are derived from the events, never incremented.
 */
@Injectable()
export class NewsletterTrackingService {
  private logger = new Logger(NewsletterTrackingService.name);

  constructor(
    private prisma: PrismaClient,
    private queues: NewsletterQueues,
    @Optional()
    @Inject(NEWSLETTER_TOKENS)
    private tokens: NewsletterTokens | null = null,
    @Optional()
    @Inject(EMAIL_QUALITY_RECORDER)
    private recorder?: EmailQualityRecorder
  ) {}

  async open(token: string, request: HitRequest) {
    const payload = this.tokens?.verify(token);

    if (payload?.kind !== 'open') {
      return;
    }

    await this.record(payload.id, {
      ...request,
      type: 'open',
      linkPosition: null,
    });
  }

  /** The honeypot is a click too: its event is what rule 2 reads. */
  async click(token: string, request: HitRequest) {
    const payload = this.tokens?.verify(token);

    if (payload?.kind !== 'click') {
      return;
    }

    const result = await this.record(payload.id, {
      ...request,
      type: 'click',
      linkPosition: payload.link,
    });

    if (result?.verdict === NewsletterEventVerdict.likelyHuman) {
      // Two minutes, past the honeypot window: a click reclassified by then
      // never reaches the append-only evidence.
      await this.queues.addEvidence(payload.id);
    }
  }

  /**
   * The evidence job: `clicked` only if the delivery still has a human click.
   * Throws when recording fails, so the job is retried.
   */
  async recordClickEvidence(deliveryId: string): Promise<boolean> {
    const delivery = await this.prisma.newsletterDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        userId: true,
        email: true,
        firstClickAt: true,
        clickCount: true,
      },
    });

    if (!this.recorder || !delivery?.firstClickAt || !delivery.clickCount) {
      return false;
    }

    await this.recorder.recordUserSignals({
      userId: delivery.userId,
      email: delivery.email,
      signals: [
        {
          type: EmailQualityEventType.clicked,
          providerEventId: `newsletter:${deliveryId}:clicked`,
          occurredAt: delivery.firstClickAt,
        },
      ],
      source: EmailQualityEventSource.newsletter,
    });

    return true;
  }

  private async record(
    deliveryId: string,
    request: HitRequest & Pick<Hit, 'type' | 'linkPosition'>
  ): Promise<Classification | null> {
    return this.prisma.$transaction(async tx => {
      const row = await tx.newsletterDelivery.findUnique({
        where: { id: deliveryId },
        select: { campaignId: true },
      });

      if (!row) {
        return null;
      }

      const [campaign] = await tx.$queryRaw<{ rolledUpAt: Date | null }[]>`
        SELECT "rolledUpAt" FROM newsletter_campaigns
        WHERE id = ${row.campaignId} FOR SHARE`;

      // After the roll-up the counters are frozen (§6.9).
      if (!campaign || campaign.rolledUpAt) {
        return null;
      }

      const [delivery] = await tx.$queryRaw<
        { sentAt: Date | null; state: NewsletterDeliveryState }[]
      >`
        SELECT "sentAt", state FROM newsletter_deliveries
        WHERE id = ${deliveryId} FOR UPDATE`;

      const recent = await tx.newsletterEvent.findMany({
        where: {
          deliveryId,
          type: { in: [NewsletterEventType.open, NewsletterEventType.click] },
        },
        select: {
          id: true,
          type: true,
          linkPosition: true,
          verdict: true,
          occurredAt: true,
        },
      });
      // Stamped under the lock, so hits are ordered as they are classified.
      const hit: Hit = { ...request, at: new Date() };
      const result = classifyHit(
        hit,
        delivery,
        recent.map(event => ({
          ...event,
          type: event.type as 'open' | 'click',
        }))
      );

      await tx.newsletterEvent.create({
        data: {
          deliveryId,
          type: hit.type,
          occurredAt: hit.at,
          linkPosition: hit.linkPosition,
          verdict: result.verdict,
          reasons: result.reasons,
          ipPrefix: ipPrefixOf(hit.ip),
          userAgent: hit.userAgent?.slice(0, USER_AGENT_MAX) || null,
        },
      });

      if (result.reclassify) {
        await tx.$executeRaw`
          UPDATE newsletter_events
          SET verdict = 'scanner', reasons = array_append(reasons, ${result.reclassify.reason})
          WHERE id = ANY(${result.reclassify.ids}) AND "deliveryId" = ${deliveryId}`;
      }

      // P11: a hit shows that a mail sent without an answer arrived.
      if (delivery.state === NewsletterDeliveryState.unknown) {
        await tx.newsletterDelivery.update({
          where: { id: deliveryId },
          data: { state: NewsletterDeliveryState.sent },
        });
      }

      await tx.$executeRaw`
        UPDATE newsletter_deliveries d SET
          "firstOpenAt" = s.first_open,
          "firstHumanOpenAt" = s.first_human,
          "firstClickAt" = s.first_click,
          "openCount" = s.opens,
          "clickCount" = s.clicks
        FROM (
          SELECT
            min("occurredAt") FILTER (
              WHERE type = 'open' OR verdict = 'likelyHuman'
            ) AS first_open,
            min("occurredAt") FILTER (WHERE verdict = 'likelyHuman') AS first_human,
            min("occurredAt") FILTER (
              WHERE type = 'click' AND verdict = 'likelyHuman'
            ) AS first_click,
            count(*) FILTER (
              WHERE type = 'open' AND verdict = 'likelyHuman'
            )::int AS opens,
            count(*) FILTER (
              WHERE type = 'click' AND verdict = 'likelyHuman'
            )::int AS clicks
          FROM newsletter_events
          WHERE "deliveryId" = ${deliveryId} AND type IN ('open', 'click')
        ) s
        WHERE d.id = ${deliveryId}`;

      return result;
    });
  }

  /** For the endpoints: a hit never fails the redirect or the pixel. */
  async safely(work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      this.logger.warn(
        `Newsletter hit not recorded: ${(error as Error).message}`
      );
    }
  }
}
