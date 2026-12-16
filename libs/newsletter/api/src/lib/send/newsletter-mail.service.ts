import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  EmailQualityEventSource,
  EmailQualityEventType,
  EmailQualityLevel,
  NewsletterDelivery,
  NewsletterDeliveryState,
  NewsletterSendStatus,
  NewsletterSkipReason,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import {
  EMAIL_QUALITY_RECORDER,
  EmailQualityRecorder,
  recordEmailQualitySafely,
} from '@wepublish/mail/api';
import {
  evaluateMergeField,
  isEligibleForNewsletterList,
  loadMergeContext,
  NEWSLETTER_MERGE_OPTIONS,
} from '@wepublish/membership/api';
import {
  matchesPlaceholderEmail,
  parsePlaceholderEmailPatterns,
  PLACEHOLDER_EMAIL_PATTERNS_SETTING,
} from '@wepublish/utils/api';
import { UnrecoverableError } from 'bullmq';
import { NewsletterTokens } from '../tokens/newsletter-token';
import {
  NEWSLETTER_MEDIUM,
  NEWSLETTER_TOKENS,
} from '../tokens/newsletter-tokens.provider';
import { MergeScopeSnapshot } from './merge-scope';
import { buildNewsletterMail, NewsletterMail } from './newsletter-message';
import { NewsletterSendService } from './newsletter-send.service';
import {
  CompiledTemplates,
  snapshotTemplates,
} from './newsletter-snapshot.service';
import { NewsletterTransport } from './newsletter-transport.service';
import { SmtpSendError } from './smtp-transport';

/** What the processor does after a job: nothing more, or slow the queue down. */
export type MailJobOutcome = 'done' | 'throttled';

const SNAPSHOT_CACHE_MS = 60_000;

/** Enhanced codes that say the address does not exist: a hard bounce (§6.4). */
const HARD_BOUNCE_CODES = new Set(['5.1.1', '5.1.2', '5.1.3', '5.1.10']);

const SETTLED = new Set<NewsletterDeliveryState>([
  NewsletterDeliveryState.sent,
  NewsletterDeliveryState.failed,
  NewsletterDeliveryState.skipped,
  NewsletterDeliveryState.unknown,
]);

interface CachedSnapshot {
  scope: MergeScopeSnapshot;
  templates: CompiledTemplates;
  links: Map<number, string>;
  trackOpens: boolean;
  trackClicks: boolean;
}

/**
 * The id Brevo's events carry: its own from the SMTP answer
 * (`250 … queued as <id>`), else our Message-ID. Without angle brackets.
 */
export const providerMessageIdOf = (
  response: string | undefined,
  own: string
) => {
  const queued = response?.match(/queued as\s+<?([^\s<>]+)>?/i)?.[1];

  return queued ?? own.replace(/^<|>$/g, '');
};

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError &&
  error.code === 'P2002';

/**
 * The mail job (§6.4): sends one delivery row, at most once. A row is
 * claimed only while the campaign is `sending`, under the campaign lock; a
 * failure is retried only when the relay certainly did not take the message
 * (P11). Every job that leaves its row final runs the completion check.
 */
@Injectable()
export class NewsletterMailService {
  private snapshots = new Map<
    string,
    { until: number; value: Promise<CachedSnapshot> }
  >();

  constructor(
    private prisma: PrismaClient,
    private sends: NewsletterSendService,
    private transport: NewsletterTransport,
    @Inject(NEWSLETTER_TOKENS) private tokens: NewsletterTokens,
    @Inject(NEWSLETTER_MEDIUM) private medium: string,
    @Optional()
    @Inject(EMAIL_QUALITY_RECORDER)
    private recorder?: EmailQualityRecorder
  ) {}

  async deliver(
    deliveryId: string,
    { lastAttempt }: { lastAttempt: boolean }
  ): Promise<MailJobOutcome> {
    // Step 1–2: settled rows and a rerun after a dead worker.
    const row = await this.prisma.newsletterDelivery.findUnique({
      where: { id: deliveryId },
    });

    if (!row) {
      return 'done';
    }

    if (SETTLED.has(row.state)) {
      await this.sends.completionCheck(row.campaignId);
      return 'done';
    }

    if (row.state === NewsletterDeliveryState.sending) {
      await this.prisma.newsletterDelivery.updateMany({
        where: {
          id: row.id,
          state: NewsletterDeliveryState.sending,
          modifiedAt: row.modifiedAt,
        },
        data: {
          state: NewsletterDeliveryState.unknown,
          sentAt: row.modifiedAt,
        },
      });
      await this.sends.completionCheck(row.campaignId);
      return 'done';
    }

    // Step 3: the claim.
    const claim = await this.claim(row);

    if (claim === 'canceled') {
      await this.sends.completionCheck(row.campaignId);
    }

    if (claim !== 'claimed') {
      return 'done';
    }

    // Step 4: what changed since the prepare.
    const recheck = await this.recheck(row);

    if ('skip' in recheck) {
      await this.settle(row.id, {
        state: NewsletterDeliveryState.skipped,
        skipReason: recheck.skip,
      });
      await this.sends.completionCheck(row.campaignId);
      return 'done';
    }

    // Steps 5–6: the mail, and the handover.
    let mail: NewsletterMail | undefined;
    let sentAt: Date | undefined;
    let info: { response?: string };

    try {
      mail = await this.build(row, recheck.email);
      sentAt = new Date();
      info = await this.transport.send(mail.envelope, mail.raw);
    } catch (error) {
      return this.failed(row, recheck.email, error, sentAt, lastAttempt);
    }

    // Step 7. A failure from here on leaves the row `sending`: the retry
    // reads it as a rerun and settles it as `unknown`, never sends again.
    await this.prisma.newsletterDelivery.updateMany({
      where: {
        id: row.id,
        state: {
          in: [
            NewsletterDeliveryState.sending,
            NewsletterDeliveryState.unknown,
          ],
        },
      },
      data: {
        state: NewsletterDeliveryState.sent,
        sentAt,
        error: null,
        providerMessageId: providerMessageIdOf(info.response, mail.messageId),
      },
    });
    await this.sends.completionCheck(row.campaignId);

    return 'done';
  }

  private async claim(row: NewsletterDelivery) {
    return this.prisma.$transaction(async tx => {
      const status = await this.lockStatus(tx, row.campaignId);

      if (status === NewsletterSendStatus.sending) {
        const { count } = await tx.newsletterDelivery.updateMany({
          where: { id: row.id, state: NewsletterDeliveryState.pending },
          data: {
            state: NewsletterDeliveryState.sending,
            attempts: { increment: 1 },
          },
        });

        return count ? 'claimed' : 'gone';
      }

      if (status === NewsletterSendStatus.canceled) {
        await tx.newsletterDelivery.updateMany({
          where: { id: row.id, state: NewsletterDeliveryState.pending },
          data: {
            state: NewsletterDeliveryState.skipped,
            skipReason: NewsletterSkipReason.canceled,
          },
        });

        return 'canceled';
      }

      // paused: the resume adds the job again.
      return 'waiting';
    });
  }

  private async lockStatus(tx: Prisma.TransactionClient, campaignId: string) {
    const [campaign] = await tx.$queryRaw<
      { sendStatus: NewsletterSendStatus | null }[]
    >`SELECT "sendStatus" FROM newsletter_campaigns WHERE id = ${campaignId} FOR SHARE`;

    return campaign?.sendStatus ?? null;
  }

  /** A `sending` row to a final state; a no-op if something else got there. */
  private settle(
    id: string,
    data: Prisma.NewsletterDeliveryUpdateManyMutationInput
  ) {
    return this.prisma.newsletterDelivery.updateMany({
      where: { id, state: NewsletterDeliveryState.sending },
      data,
    });
  }

  private async recheck(
    row: NewsletterDelivery
  ): Promise<{ skip: NewsletterSkipReason } | { email: string }> {
    const [user, subscriber, campaign, setting] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: row.userId },
        select: {
          active: true,
          email: true,
          emailQuality: { select: { level: true, email: true } },
        },
      }),
      row.subscriberId ?
        this.prisma.newsletterSubscriber.findUnique({
          where: { id: row.subscriberId },
          select: { confirmedAt: true, unsubscribedAt: true },
        })
      : null,
      this.prisma.newsletterCampaign.findUniqueOrThrow({
        where: { id: row.campaignId },
        select: {
          list: {
            select: {
              requiresSubscription: true,
              anyMemberPlan: true,
              memberPlans: { select: { memberPlanId: true } },
            },
          },
        },
      }),
      this.prisma.setting.findUnique({
        where: { name: PLACEHOLDER_EMAIL_PATTERNS_SETTING },
      }),
    ]);

    if (!subscriber?.confirmedAt || subscriber.unsubscribedAt) {
      return { skip: NewsletterSkipReason.unsubscribedMeanwhile };
    }

    if (!user?.active) {
      return { skip: NewsletterSkipReason.userInactive };
    }

    const list = campaign.list;

    if (list?.requiresSubscription) {
      const subscriptions = await this.prisma.subscription.findMany({
        where: { userID: row.userId, confirmed: true },
        select: {
          memberPlanID: true,
          confirmed: true,
          startsAt: true,
          paidUntil: true,
          paymentMethod: { select: { gracePeriod: true } },
        },
      });
      const eligible = isEligibleForNewsletterList(
        {
          requiresSubscription: true,
          anyMemberPlan: list.anyMemberPlan,
          memberPlanIds: list.memberPlans.map(plan => plan.memberPlanId),
        },
        subscriptions.map(subscription => ({
          ...subscription,
          gracePeriod: subscription.paymentMethod.gracePeriod,
        }))
      );

      if (!eligible) {
        return { skip: NewsletterSkipReason.notEligible };
      }
    }

    const email = user.email.trim().toLowerCase();

    if (!email) {
      return { skip: NewsletterSkipReason.noAddress };
    }

    if (
      user.emailQuality?.level === EmailQualityLevel.dead &&
      user.emailQuality.email.toLowerCase() === email
    ) {
      return { skip: NewsletterSkipReason.deadAddress };
    }

    if (
      matchesPlaceholderEmail(
        email,
        parsePlaceholderEmailPatterns(setting?.value)
      )
    ) {
      return { skip: NewsletterSkipReason.placeholderAddress };
    }

    if (email !== row.email) {
      try {
        await this.prisma.newsletterDelivery.update({
          where: { id: row.id },
          data: { email },
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          return { skip: NewsletterSkipReason.duplicateAddress };
        }

        throw error;
      }
    }

    return { email };
  }

  private snapshot(campaignId: string): Promise<CachedSnapshot> {
    const now = Date.now();
    const cached = this.snapshots.get(campaignId);

    if (cached && cached.until > now) {
      return cached.value;
    }

    for (const [id, entry] of this.snapshots) {
      if (entry.until <= now) {
        this.snapshots.delete(id);
      }
    }

    const value = this.loadSnapshot(campaignId);
    this.snapshots.set(campaignId, { until: now + SNAPSHOT_CACHE_MS, value });
    value.catch(() => this.snapshots.delete(campaignId));

    return value;
  }

  private async loadSnapshot(campaignId: string): Promise<CachedSnapshot> {
    const campaign = await this.prisma.newsletterCampaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: {
        subject: true,
        html: true,
        text: true,
        mergeScope: true,
        compiledAt: true,
        trackOpens: true,
        trackClicks: true,
        links: { select: { position: true, url: true } },
      },
    });

    if (!campaign.compiledAt || campaign.html == null || !campaign.mergeScope) {
      throw new Error(`Campaign ${campaignId} has no snapshot`);
    }

    return {
      scope: campaign.mergeScope as unknown as MergeScopeSnapshot,
      templates: snapshotTemplates({
        subject: campaign.subject ?? '',
        html: campaign.html,
        text: campaign.text ?? '',
      }),
      links: new Map(campaign.links.map(link => [link.position, link.url])),
      trackOpens: !!campaign.trackOpens,
      trackClicks: !!campaign.trackClicks,
    };
  }

  private async build(row: NewsletterDelivery, email: string) {
    const [snapshot, context, subscriptions] = await Promise.all([
      this.snapshot(row.campaignId),
      loadMergeContext(this.prisma, row.userId),
      this.prisma.newsletterSubscriber.findMany({
        where: {
          userId: row.userId,
          confirmedAt: { not: null },
          unsubscribedAt: null,
        },
        select: { listId: true },
      }),
    ]);

    const values: Record<string, string> =
      context ?
        Object.fromEntries(
          snapshot.scope.definitions.map(({ tag, expression }) => [
            tag,
            evaluateMergeField(expression, context, NEWSLETTER_MERGE_OPTIONS),
          ])
        )
      : {};

    return buildNewsletterMail({
      scope: snapshot.scope,
      templates: snapshot.templates,
      links: snapshot.links,
      campaignId: row.campaignId,
      delivery: { id: row.id },
      email,
      values,
      listIds: new Set(subscriptions.map(({ listId }) => listId)),
      tokens: this.tokens,
      medium: this.medium,
      trackOpens: snapshot.trackOpens,
      trackClicks: snapshot.trackClicks,
      now: new Date(),
    });
  }

  /** Step 8: act on what the error proves (P11). */
  private async failed(
    row: NewsletterDelivery,
    email: string,
    error: unknown,
    sentAt: Date | undefined,
    lastAttempt: boolean
  ): Promise<MailJobOutcome> {
    // Nothing reached the relay before the send call, and the pool throws
    // nothing but `SmtpSendError` once it runs.
    const kind = error instanceof SmtpSendError ? error.kind : 'temporary';
    const message = error instanceof Error ? error.message : String(error);

    if (kind === 'unknown') {
      await this.settle(row.id, {
        state: NewsletterDeliveryState.unknown,
        sentAt: sentAt ?? new Date(),
        error: message,
      });
      await this.sends.completionCheck(row.campaignId);
      return 'done';
    }

    if (kind === 'recipientRefused') {
      const smtpError = error as SmtpSendError;
      const hardBounce = HARD_BOUNCE_CODES.has(smtpError.enhanced ?? '');
      const detail = smtpError.cause.response ?? message;
      const now = new Date();

      await this.settle(row.id, {
        state: NewsletterDeliveryState.failed,
        error: message,
        ...(hardBounce ? { bouncedAt: now, bounceDetail: detail } : {}),
      });

      if (hardBounce) {
        await recordEmailQualitySafely(this.recorder, recorder =>
          recorder.recordUserSignals({
            userId: row.userId,
            email,
            signals: [
              {
                type: EmailQualityEventType.hardBounce,
                detail,
                occurredAt: now,
                providerEventId: `newsletter:${row.id}:hardBounce`,
              },
            ],
            source: EmailQualityEventSource.send,
          })
        );
      }

      await this.sends.completionCheck(row.campaignId);
      throw new UnrecoverableError(message);
    }

    // throttled, senderRefused, temporary: the relay did not take it.
    const given = await this.prisma.$transaction(async tx => {
      const status = await this.lockStatus(tx, row.campaignId);
      const update = (data: Prisma.NewsletterDeliveryUpdateManyMutationInput) =>
        tx.newsletterDelivery.updateMany({
          where: { id: row.id, state: NewsletterDeliveryState.sending },
          data,
        });

      if (status === NewsletterSendStatus.sending) {
        if (kind === 'temporary' && lastAttempt) {
          await update({
            state: NewsletterDeliveryState.failed,
            error: message,
          });
          return 'failed' as const;
        }

        await update({
          state: NewsletterDeliveryState.pending,
          error: message,
        });

        if (kind === 'senderRefused') {
          await tx.newsletterCampaign.updateMany({
            where: {
              id: row.campaignId,
              sendStatus: NewsletterSendStatus.sending,
            },
            data: {
              sendStatus: NewsletterSendStatus.paused,
              sendError: `SMTP-Anmeldung abgelehnt: ${message}`,
            },
          });
        }

        return 'sending' as const;
      }

      if (status === NewsletterSendStatus.paused) {
        await update({
          state: NewsletterDeliveryState.pending,
          error: message,
        });
        return 'paused' as const;
      }

      await update({
        state: NewsletterDeliveryState.skipped,
        skipReason: NewsletterSkipReason.canceled,
      });
      return 'canceled' as const;
    });

    if (given === 'failed' || given === 'canceled') {
      await this.sends.completionCheck(row.campaignId);
      return 'done';
    }

    if (given === 'sending' && kind === 'throttled') {
      return 'throttled';
    }

    if (given === 'sending' && kind === 'temporary') {
      throw error;
    }

    return 'done';
  }
}
