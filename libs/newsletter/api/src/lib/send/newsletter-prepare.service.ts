import { Injectable } from '@nestjs/common';
import {
  NewsletterCampaignChannel,
  NewsletterDeliveryState,
  NewsletterRampState,
  NewsletterSendStatus,
  NewsletterSkipReason,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { NewsletterQueues } from '../queue/newsletter-queues';
import {
  AudienceReader,
  NewsletterAudienceService,
} from './newsletter-audience.service';
import { NewsletterSendService } from './newsletter-send.service';
import {
  NewsletterSnapshotService,
  SnapshotError,
} from './newsletter-snapshot.service';

/**
 * The job is not this campaign's any more: another generation, a cancel, a
 * list that went back to Mailchimp. The processor ends it quietly.
 */
export class PrepareStale extends Error {
  constructor(message = 'The prepare job is not current any more') {
    super(message);
    this.name = 'PrepareStale';
  }
}

const PAGE = 1000;

/**
 * The prepare job (§6.4): compile the snapshot, resolve the audience into
 * delivery rows, start the send and queue its mails. It is idempotent: a
 * rerun continues where the last run stopped.
 *
 * Every write that depends on the campaign's status locks its row and checks
 * status and generation first (concurrency rule), so a cancel during the
 * prepare is never overwritten.
 */
@Injectable()
export class NewsletterPrepareService {
  constructor(
    private prisma: PrismaClient,
    private snapshots: NewsletterSnapshotService,
    private sends: NewsletterSendService,
    private queues: NewsletterQueues,
    private audience: NewsletterAudienceService
  ) {}

  async prepare(campaignId: string, generation: number) {
    const step = await this.start(campaignId, generation);

    if (step === 'preparing') {
      await this.compile(campaignId, generation);
      await this.resolveAudience(campaignId, generation);
      await this.startSending(campaignId, generation);
    }

    await this.queueMails(campaignId);
    await this.sends.completionCheck(campaignId);
  }

  /** `preparing → failed` for good, with what the editor reads. */
  async fail(campaignId: string, generation: number, message: string) {
    await this.prisma.newsletterCampaign.updateMany({
      where: {
        id: campaignId,
        sendGeneration: generation,
        sendStatus: NewsletterSendStatus.preparing,
      },
      data: { sendStatus: NewsletterSendStatus.failed, sendError: message },
    });
  }

  /** Step 1: `scheduled → preparing`, or where a dead run stopped. */
  private async start(campaignId: string, generation: number) {
    const step = await this.prisma.$transaction(async tx => {
      const campaign = await tx.newsletterCampaign.findUnique({
        where: { id: campaignId },
        select: {
          listId: true,
          channel: true,
          sendStatus: true,
          sendGeneration: true,
        },
      });

      if (!campaign || campaign.sendGeneration !== generation) {
        throw new PrepareStale();
      }

      if (campaign.sendStatus === NewsletterSendStatus.sending) {
        return 'sending' as const;
      }

      if (campaign.sendStatus === NewsletterSendStatus.preparing) {
        return 'preparing' as const;
      }

      if (
        campaign.sendStatus !== NewsletterSendStatus.scheduled ||
        campaign.channel !== NewsletterCampaignChannel.smtp ||
        !campaign.listId
      ) {
        throw new PrepareStale();
      }

      const [list] = await tx.$queryRaw<{ rampState: NewsletterRampState }[]>`
        SELECT "rampState" FROM newsletter_lists
        WHERE id = ${campaign.listId} FOR SHARE`;

      const sendable =
        list?.rampState === NewsletterRampState.ramping ||
        list?.rampState === NewsletterRampState.smtp;

      const { count } = await tx.newsletterCampaign.updateMany({
        where: {
          id: campaignId,
          sendGeneration: generation,
          sendStatus: NewsletterSendStatus.scheduled,
        },
        data:
          sendable ?
            { sendStatus: NewsletterSendStatus.preparing }
          : {
              sendStatus: NewsletterSendStatus.failed,
              sendError: 'Liste wird über Mailchimp versandt',
            },
      });

      // Returned, not thrown: a throw would roll the failure back.
      return count && sendable ? ('preparing' as const) : ('stale' as const);
    });

    if (step === 'stale') {
      throw new PrepareStale();
    }

    return step;
  }

  /** Locks the campaign row and checks it is still this run's. */
  private async lockCurrent(
    tx: Prisma.TransactionClient,
    campaignId: string,
    generation: number,
    mode: 'share' | 'update'
  ) {
    const [campaign] =
      mode === 'share' ?
        await tx.$queryRaw<
          { sendStatus: NewsletterSendStatus | null; sendGeneration: number }[]
        >`SELECT "sendStatus", "sendGeneration" FROM newsletter_campaigns
          WHERE id = ${campaignId} FOR SHARE`
      : await tx.$queryRaw<
          { sendStatus: NewsletterSendStatus | null; sendGeneration: number }[]
        >`SELECT "sendStatus", "sendGeneration" FROM newsletter_campaigns
          WHERE id = ${campaignId} FOR UPDATE`;

    if (
      campaign?.sendStatus !== NewsletterSendStatus.preparing ||
      campaign.sendGeneration !== generation
    ) {
      throw new PrepareStale();
    }
  }

  /**
   * Step 2. The whole snapshot is written in one transaction, so a retry
   * after a crash finds either none or all of it, never links without HTML.
   * Throws `SnapshotError` for what the editor has to fix.
   */
  private async compile(campaignId: string, generation: number) {
    const campaign = await this.prisma.newsletterCampaign.findUniqueOrThrow({
      where: { id: campaignId },
    });

    if (campaign.compiledAt) {
      return;
    }

    const snapshot = await this.snapshots.compile(campaign);

    await this.prisma.$transaction(async tx => {
      await this.lockCurrent(tx, campaignId, generation, 'update');
      await tx.newsletterLink.deleteMany({ where: { campaignId } });
      await tx.newsletterLink.createMany({
        data: snapshot.links.map(link => ({ ...link, campaignId })),
      });
      await tx.newsletterCampaign.update({
        where: { id: campaignId },
        data: {
          subject: snapshot.subject,
          fromName: snapshot.scope.sender.fromName,
          fromAddress: snapshot.scope.sender.fromAddress,
          replyTo: snapshot.scope.sender.replyToAddress,
          html: snapshot.html,
          text: snapshot.text,
          webHtml: snapshot.webHtml,
          mergeScope: snapshot.scope as unknown as Prisma.InputJsonValue,
          compiledAt: new Date(),
        },
      });
    });
  }

  /** Step 3, in pages of 1000 users, each in its own locked transaction. */
  private async resolveAudience(campaignId: string, generation: number) {
    const { listId } = await this.prisma.newsletterCampaign.findUniqueOrThrow({
      where: { id: campaignId },
      select: { listId: true },
    });

    // The list's deletion sets it to null: no retry can bring it back.
    if (!listId) {
      throw new SnapshotError([
        'Die Liste dieser Kampagne gibt es nicht mehr.',
      ]);
    }

    for await (const page of this.audience.pages(listId)) {
      await this.writePage(campaignId, generation, page);
    }
  }

  private async writePage(
    campaignId: string,
    generation: number,
    readers: AudienceReader[]
  ) {
    const row = (reader: AudienceReader) => ({
      campaignId,
      userId: reader.userId,
      subscriberId: reader.id,
      email: reader.email,
    });

    await this.prisma.$transaction(async tx => {
      await this.lockCurrent(tx, campaignId, generation, 'share');

      const skipped = readers.flatMap(reader =>
        reader.skipReason ?
          [
            {
              ...row(reader),
              state: NewsletterDeliveryState.skipped,
              skipReason: reader.skipReason,
            },
          ]
        : []
      );
      const skippedIds = new Set(skipped.map(({ userId }) => userId));

      await tx.newsletterDelivery.createMany({
        data: skipped,
        skipDuplicates: true,
      });
      // ON CONFLICT DO NOTHING without a target: gives way to the unique
      // index per user and to the partial one per address alike. The page
      // is sorted by user id, so the lowest id wins an address.
      await tx.newsletterDelivery.createMany({
        data: readers
          .filter(reader => !skippedIds.has(reader.userId))
          .map(reader => ({
            ...row(reader),
            state: NewsletterDeliveryState.pending,
          })),
        skipDuplicates: true,
      });

      const written = new Set(
        (
          await tx.newsletterDelivery.findMany({
            where: {
              campaignId,
              userId: { in: readers.map(reader => reader.userId) },
            },
            select: { userId: true },
          })
        ).map(({ userId }) => userId)
      );

      await tx.newsletterDelivery.createMany({
        data: readers
          .filter(reader => !written.has(reader.userId))
          .map(reader => ({
            ...row(reader),
            state: NewsletterDeliveryState.skipped,
            skipReason: NewsletterSkipReason.duplicateAddress,
          })),
        skipDuplicates: true,
      });
    });
  }

  /** Step 4: `preparing → sending`, under the same lock as the pages. */
  private async startSending(campaignId: string, generation: number) {
    await this.prisma.$transaction(async tx => {
      await this.lockCurrent(tx, campaignId, generation, 'update');

      await tx.newsletterCampaign.update({
        where: { id: campaignId },
        data: {
          sendStatus: NewsletterSendStatus.sending,
          startedAt: new Date(),
          totalCount: await tx.newsletterDelivery.count({
            where: { campaignId },
          }),
        },
      });
    });
  }

  /**
   * Step 5, after step 4 on purpose: a job added earlier would find the
   * campaign not `sending` and return, and its row would wait for nothing.
   */
  private async queueMails(campaignId: string) {
    let cursor: string | undefined;

    for (;;) {
      const rows = await this.prisma.newsletterDelivery.findMany({
        where: { campaignId, state: NewsletterDeliveryState.pending },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      if (!rows.length) {
        return;
      }

      await this.queues.addMails(rows.map(row => row.id));
      cursor = rows[rows.length - 1].id;
    }
  }
}
