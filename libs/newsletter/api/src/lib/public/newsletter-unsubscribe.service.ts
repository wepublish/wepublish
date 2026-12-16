import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  EmailQualityEventSource,
  EmailQualityEventType,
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
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NEWSLETTER_TOKENS } from '../tokens/newsletter-tokens.provider';

export interface NewsletterUnsubscribeInfo {
  listName: string;
}

const DELIVERY_SELECT = {
  id: true,
  userId: true,
  subscriberId: true,
  email: true,
  campaign: {
    select: {
      id: true,
      listId: true,
      list: { select: { name: true } },
      mergeScope: true,
    },
  },
} satisfies Prisma.NewsletterDeliverySelect;

type Delivery = Prisma.NewsletterDeliveryGetPayload<{
  select: typeof DELIVERY_SELECT;
}>;

/** The list's name now, or as it was when the issue went out. */
const listNameOf = (delivery: Delivery) => {
  const snapshot = delivery.campaign.mergeScope as {
    list?: { name?: string };
  } | null;

  return delivery.campaign.list?.name ?? snapshot?.list?.name ?? '';
};

/**
 * The unsubscribe link of a newsletter mail (§6.8), from the RFC 8058
 * one-click POST and from the website's unsubscribe page alike. It takes the
 * reader off the campaign's list at once, and is idempotent: a second call
 * changes nothing and writes no second event.
 */
@Injectable()
export class NewsletterUnsubscribeService {
  constructor(
    private prisma: PrismaClient,
    @Optional()
    @Inject(NEWSLETTER_TOKENS)
    private tokens: NewsletterTokens | null = null,
    @Optional()
    @Inject(EMAIL_QUALITY_RECORDER)
    private recorder: EmailQualityRecorder | null = null
  ) {}

  private async delivery(token: string): Promise<Delivery | null> {
    const payload = this.tokens?.verify(token);

    if (payload?.kind !== 'unsubscribe') {
      return null;
    }

    return this.prisma.newsletterDelivery.findUnique({
      where: { id: payload.id },
      select: DELIVERY_SELECT,
    });
  }

  /** What the unsubscribe page shows: the list's name, nothing personal. */
  async info(token: string): Promise<NewsletterUnsubscribeInfo | null> {
    const delivery = await this.delivery(token);

    return delivery ? { listName: listNameOf(delivery) } : null;
  }

  async unsubscribe(token: string): Promise<NewsletterUnsubscribeInfo | null> {
    const delivery = await this.delivery(token);

    if (!delivery) {
      return null;
    }

    const now = new Date();

    await this.prisma.$transaction(async tx => {
      // The roll-up sets rolledUpAt under an exclusive lock, so no event
      // lands after it (§6.4, concurrency rule).
      const [campaign] = await tx.$queryRaw<{ rolledUpAt: Date | null }[]>`
        SELECT "rolledUpAt" FROM newsletter_campaigns
        WHERE id = ${delivery.campaign.id} FOR SHARE`;

      await tx.newsletterSubscriber.updateMany({
        where:
          delivery.subscriberId ?
            { id: delivery.subscriberId, unsubscribedAt: null }
          : {
              userId: delivery.userId,
              listId: delivery.campaign.listId ?? undefined,
              unsubscribedAt: null,
            },
        data: { unsubscribedAt: now },
      });

      const { count } = await tx.newsletterDelivery.updateMany({
        where: { id: delivery.id, unsubscribedAt: null },
        data: { unsubscribedAt: now },
      });

      // The reader had the mail (P11).
      await tx.newsletterDelivery.updateMany({
        where: { id: delivery.id, state: NewsletterDeliveryState.unknown },
        data: { state: NewsletterDeliveryState.sent },
      });

      if (count && !campaign?.rolledUpAt) {
        await tx.newsletterEvent.create({
          data: {
            deliveryId: delivery.id,
            type: NewsletterEventType.unsubscribe,
            occurredAt: now,
          },
        });
      }
    });

    await recordEmailQualitySafely(this.recorder, recorder =>
      recorder.recordUserSignals({
        userId: delivery.userId,
        email: delivery.email,
        signals: [
          {
            type: EmailQualityEventType.optedOut,
            providerEventId: `newsletter:${delivery.id}:optedOut`,
          },
        ],
        source: EmailQualityEventSource.newsletter,
      })
    );

    return { listName: listNameOf(delivery) };
  }
}
