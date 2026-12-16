import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  EmailQualityEventSource,
  NewsletterDeliveryState,
  NewsletterEventType,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import {
  EMAIL_QUALITY_RECORDER,
  EmailQualityRecorder,
  recordEmailQualitySafely,
} from '@wepublish/mail/api';
import { RelayEvent } from './brevo-relay';

/** The delivery's outcome field per event type (P13), and its detail. */
const OUTCOME: Record<
  NewsletterEventType,
  {
    at: keyof Prisma.NewsletterDeliveryUpdateManyMutationInput;
    detail?: string;
  } | null
> = {
  delivered: { at: 'deliveredAt' },
  softBounce: { at: 'softBouncedAt', detail: 'softBounceDetail' },
  hardBounce: { at: 'bouncedAt', detail: 'bounceDetail' },
  blocked: { at: 'blockedAt', detail: 'blockDetail' },
  complaint: { at: 'complainedAt' },
  unsubscribe: { at: 'unsubscribedAt' },
  open: null,
  click: null,
};

/** A complaint or an unsubscribe takes the reader off the campaign's list. */
const LEAVES_LIST = new Set<NewsletterEventType>([
  NewsletterEventType.complaint,
  NewsletterEventType.unsubscribe,
]);

/**
 * Applies one relay event (§6.8). Every step is idempotent, so a retried or
 * reordered event is simply applied again: the raw event is stored once by
 * its `providerEventId`, each outcome field is set by the first event of its
 * type, and evidence is keyed per delivery and type.
 */
@Injectable()
export class NewsletterRelayEventsService {
  constructor(
    private prisma: PrismaClient,
    @Optional()
    @Inject(EMAIL_QUALITY_RECORDER)
    private recorder?: EmailQualityRecorder
  ) {}

  /** False for a delivery we do not know: nothing is written. */
  async apply(event: RelayEvent): Promise<boolean> {
    const delivery = await this.prisma.newsletterDelivery.findFirst({
      where:
        event.deliveryId ? { id: event.deliveryId }
        : event.messageId ? { providerMessageId: event.messageId }
        : { id: '' },
      select: {
        id: true,
        campaignId: true,
        userId: true,
        subscriberId: true,
        email: true,
        campaign: { select: { listId: true } },
      },
    });

    if (!delivery) {
      return false;
    }

    const outcome = OUTCOME[event.type];

    await this.prisma.$transaction(async tx => {
      const [campaign] = await tx.$queryRaw<{ rolledUpAt: Date | null }[]>`
        SELECT "rolledUpAt" FROM newsletter_campaigns
        WHERE id = ${delivery.campaignId} FOR SHARE`;

      // After the roll-up the raw event is no longer kept (§6.9).
      if (!campaign?.rolledUpAt) {
        await tx.newsletterEvent.createMany({
          data: [
            {
              deliveryId: delivery.id,
              type: event.type,
              occurredAt: event.occurredAt,
              providerEventId: event.providerEventId,
              detail: event.detail,
            },
          ],
          skipDuplicates: true,
        });
      }

      if (outcome) {
        await tx.newsletterDelivery.updateMany({
          where: { id: delivery.id, [outcome.at]: null },
          data: {
            [outcome.at]: event.occurredAt,
            ...(outcome.detail ? { [outcome.detail]: event.detail } : {}),
          },
        });
      }

      // The relay had the mail (P11).
      await tx.newsletterDelivery.updateMany({
        where: { id: delivery.id, state: NewsletterDeliveryState.unknown },
        data: { state: NewsletterDeliveryState.sent },
      });

      if (LEAVES_LIST.has(event.type)) {
        await tx.newsletterSubscriber.updateMany({
          where: {
            unsubscribedAt: null,
            ...(delivery.subscriberId ?
              { id: delivery.subscriberId }
            : {
                userId: delivery.userId,
                listId: delivery.campaign.listId ?? '',
              }),
          },
          data: { unsubscribedAt: event.occurredAt },
        });
      }
    });

    if (event.evidence) {
      const evidence = event.evidence;

      await recordEmailQualitySafely(this.recorder, recorder =>
        recorder.recordUserSignals({
          userId: delivery.userId,
          email: delivery.email,
          signals: [
            {
              type: evidence,
              detail: event.detail,
              occurredAt: event.occurredAt,
              providerEventId: `newsletter:${delivery.id}:${evidence}`,
            },
          ],
          source: EmailQualityEventSource.webhook,
        })
      );
    }

    return true;
  }
}
