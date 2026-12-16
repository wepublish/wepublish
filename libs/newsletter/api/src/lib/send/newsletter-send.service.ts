import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  NewsletterCampaign,
  NewsletterCampaignChannel,
  NewsletterCampaignStatus,
  NewsletterDeliveryState,
  NewsletterRampState,
  NewsletterSendStatus,
  NewsletterSkipReason,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { SettingName } from '@wepublish/settings/api';
import {
  NewsletterJobState,
  NewsletterQueues,
} from '../queue/newsletter-queues';
import { parseDocument } from '../parse';

/** A send control refused because of the campaign's state. */
export class SendRefused extends BadRequestException {}

/** Derived on read, never stored (§6.4). */
export enum NewsletterSendAlert {
  stalled = 'stalled',
  overdue = 'overdue',
}

export interface ScheduleInput {
  subject: string;
  preheader: string;
  /** Empty means now. */
  scheduledAt?: Date | null;
  /** Empty means the medium's setting (D10). */
  trackOpens?: boolean | null;
  trackClicks?: boolean | null;
  /** Empty means no UTM parameters (§6.6). */
  utmCampaign?: string | null;
}

export const LIVE_JOB_STATES = new Set<NewsletterJobState>([
  'waiting',
  'delayed',
  'active',
  'prioritized',
  'waiting-children',
]);

const MINUTE = 60_000;
/** Well past BullMQ's lock and stall interval. */
const STRANDED_AFTER_MS = 5 * MINUTE;
const ALERT_AFTER_MS = 10 * MINUTE;
const IMPORT_MAX_AGE_MS = 24 * 60 * MINUTE;
const PAGE = 10_000;

/** Everything the prepare job writes, so a new attempt starts clean (P7). */
export const NO_SNAPSHOT = {
  html: null,
  text: null,
  webHtml: null,
  mergeScope: Prisma.DbNull,
  compiledAt: null,
  fromName: null,
  fromAddress: null,
  replyTo: null,
} satisfies Prisma.NewsletterCampaignUpdateInput;

type LockedCampaign = {
  listId: string | null;
  channel: NewsletterCampaignChannel;
  status: NewsletterCampaignStatus;
  sendStatus: NewsletterSendStatus | null;
  startedAt: Date | null;
  sendGeneration: number;
  document: Prisma.JsonValue;
};

/**
 * The campaign's send states and their controls (§6.4). Every transition is
 * made with the campaign row locked or as one conditional update, so two
 * actors never both make one; the prepare and mail jobs check the status
 * under a shared lock of the same row before they write.
 */
@Injectable()
export class NewsletterSendService {
  private logger = new Logger('NewsletterSendService');

  constructor(
    private prisma: PrismaClient,
    private queues: NewsletterQueues
  ) {}

  private async existing(id: string) {
    const campaign = await this.prisma.newsletterCampaign.findUnique({
      where: { id },
    });

    if (!campaign) {
      throw new NotFoundException('Kampagne nicht gefunden');
    }

    return campaign;
  }

  private async trackingDefaults() {
    const rows = await this.prisma.setting.findMany({
      where: {
        name: {
          in: [
            SettingName.NEWSLETTER_TRACK_OPENS,
            SettingName.NEWSLETTER_TRACK_CLICKS,
          ],
        },
      },
    });
    const value = (name: SettingName) =>
      rows.find(row => row.name === name)?.value !== false;

    return {
      trackOpens: value(SettingName.NEWSLETTER_TRACK_OPENS),
      trackClicks: value(SettingName.NEWSLETTER_TRACK_CLICKS),
    };
  }

  async schedule(
    id: string,
    input: ScheduleInput,
    userId: string | null
  ): Promise<NewsletterCampaign> {
    const subject = input.subject.trim();

    if (!subject) {
      throw new SendRefused('Der Betreff fehlt');
    }

    const defaults = await this.trackingDefaults();
    const scheduledAt = input.scheduledAt ?? new Date();

    const campaign = await this.prisma.$transaction(async tx => {
      const peek = await tx.newsletterCampaign.findUnique({
        where: { id },
        select: { listId: true },
      });

      if (!peek) {
        throw new NotFoundException('Kampagne nicht gefunden');
      }

      // The list first, then the campaign: the prepare job takes them in the
      // same order. A state change of the list waits for this, or this sees it.
      const [list] =
        peek.listId ?
          await tx.$queryRaw<
            { rampState: NewsletterRampState; lastImportAt: Date | null }[]
          >`SELECT "rampState", "lastImportAt" FROM newsletter_lists
            WHERE id = ${peek.listId} FOR SHARE`
        : [];
      const [locked] = await tx.$queryRaw<LockedCampaign[]>`
        SELECT "listId", channel, status, "sendStatus", "startedAt",
               "sendGeneration", document
        FROM newsletter_campaigns WHERE id = ${id} FOR UPDATE`;

      if (locked.listId !== peek.listId) {
        throw new SendRefused(
          'Die Kampagne wurde eben geändert. Bitte noch einmal versuchen.'
        );
      }

      if (locked.channel !== NewsletterCampaignChannel.smtp) {
        throw new SendRefused('Diese Kampagne wird über Mailchimp versandt');
      }

      if (locked.status === NewsletterCampaignStatus.archived) {
        throw new SendRefused('Eine archivierte Kampagne wird nicht versandt');
      }

      if (locked.startedAt) {
        throw new SendRefused('Diese Kampagne wurde schon versandt');
      }

      if (
        locked.sendStatus &&
        locked.sendStatus !== NewsletterSendStatus.canceled &&
        locked.sendStatus !== NewsletterSendStatus.failed
      ) {
        throw new SendRefused(
          'Die Kampagne ist schon geplant oder wird versandt'
        );
      }

      if (!locked.listId || !list) {
        throw new SendRefused('Die Kampagne hat keine Liste');
      }

      if (
        list.rampState === NewsletterRampState.mailchimp ||
        list.rampState === NewsletterRampState.rollingBack
      ) {
        throw new SendRefused('Die Liste wird über Mailchimp versandt');
      }

      if (
        list.rampState === NewsletterRampState.ramping &&
        (!list.lastImportAt ||
          Date.now() - list.lastImportAt.getTime() > IMPORT_MAX_AGE_MS)
      ) {
        throw new SendRefused(
          'Der letzte Import aus Mailchimp ist älter als 24 Stunden'
        );
      }

      // The renderer reads the preheader from the document.
      const document = parseDocument({
        ...(locked.document as object),
        preheader: input.preheader,
      });

      const updated = await tx.newsletterCampaign.update({
        where: { id },
        data: {
          ...NO_SNAPSHOT,
          document: document as unknown as Prisma.InputJsonValue,
          sendStatus: NewsletterSendStatus.scheduled,
          sendGeneration: { increment: 1 },
          scheduledAt,
          scheduledById: userId,
          subject,
          trackOpens: input.trackOpens ?? defaults.trackOpens,
          trackClicks: input.trackClicks ?? defaults.trackClicks,
          utmCampaign: input.utmCampaign?.trim() || null,
          sendError: null,
          finishedAt: null,
          totalCount: 0,
        },
      });

      // Rows of an attempt that failed or was cancelled before its start.
      await tx.newsletterDelivery.deleteMany({ where: { campaignId: id } });
      await tx.newsletterLink.deleteMany({ where: { campaignId: id } });

      return updated;
    });

    await this.queues.addPrepare(
      id,
      campaign.sendGeneration,
      scheduledAt.getTime() - Date.now()
    );

    return campaign;
  }

  async cancel(id: string): Promise<NewsletterCampaign> {
    const { started, generation } = await this.prisma.$transaction(async tx => {
      const [locked] = await tx.$queryRaw<LockedCampaign[]>`
          SELECT "sendStatus", "startedAt", "sendGeneration"
          FROM newsletter_campaigns WHERE id = ${id} FOR UPDATE`;

      if (!locked) {
        throw new NotFoundException('Kampagne nicht gefunden');
      }

      const { sendStatus, startedAt, sendGeneration } = locked;

      if (
        !startedAt &&
        (sendStatus === NewsletterSendStatus.scheduled ||
          sendStatus === NewsletterSendStatus.preparing)
      ) {
        await tx.newsletterCampaign.update({
          where: { id },
          data: {
            ...NO_SNAPSHOT,
            sendStatus: NewsletterSendStatus.canceled,
            totalCount: 0,
          },
        });
        await tx.newsletterDelivery.deleteMany({ where: { campaignId: id } });
        await tx.newsletterLink.deleteMany({ where: { campaignId: id } });

        return { started: false, generation: sendGeneration };
      }

      if (
        startedAt &&
        (sendStatus === NewsletterSendStatus.sending ||
          sendStatus === NewsletterSendStatus.paused)
      ) {
        await tx.newsletterCampaign.update({
          where: { id },
          data: { sendStatus: NewsletterSendStatus.canceled },
        });
        // A mail in flight settles its own row (mail job, step 8).
        await tx.newsletterDelivery.updateMany({
          where: { campaignId: id, state: NewsletterDeliveryState.pending },
          data: {
            state: NewsletterDeliveryState.skipped,
            skipReason: NewsletterSkipReason.canceled,
          },
        });

        return { started: true, generation: sendGeneration };
      }

      throw new SendRefused('Diese Kampagne kann nicht abgebrochen werden');
    });

    if (started) {
      await this.recover(id);
      await this.completionCheck(id);
    } else {
      // An active prepare job finds the campaign cancelled and stops.
      await this.queues
        .removePrepare(id, generation)
        .catch(error =>
          this.logger.warn(
            `Could not remove the prepare job of ${id}: ${(error as Error).message}`
          )
        );
    }

    return this.existing(id);
  }

  async pause(id: string): Promise<NewsletterCampaign> {
    const { count } = await this.prisma.newsletterCampaign.updateMany({
      where: { id, sendStatus: NewsletterSendStatus.sending },
      data: { sendStatus: NewsletterSendStatus.paused },
    });

    if (!count) {
      await this.existing(id);
      throw new SendRefused('Nur ein laufender Versand kann pausiert werden');
    }

    return this.existing(id);
  }

  /** Resume a pause, and the recovery for a `sendAlert`. */
  async resume(id: string): Promise<NewsletterCampaign> {
    const campaign = await this.existing(id);

    switch (campaign.sendStatus) {
      case NewsletterSendStatus.paused: {
        const { count } = await this.prisma.newsletterCampaign.updateMany({
          where: { id, sendStatus: NewsletterSendStatus.paused },
          data: { sendStatus: NewsletterSendStatus.sending, sendError: null },
        });

        if (!count) {
          throw new SendRefused('Dieser Versand kann nicht fortgesetzt werden');
        }

        await this.restart(id);
        break;
      }

      case NewsletterSendStatus.sending:
        await this.restart(id);
        break;

      case NewsletterSendStatus.scheduled:
      case NewsletterSendStatus.preparing: {
        const generation = campaign.sendGeneration;

        await this.queues.removePrepare(id, generation, [
          'failed',
          'completed',
        ]);

        if (
          !LIVE_JOB_STATES.has(
            await this.queues.prepareJobState(id, generation)
          )
        ) {
          const at =
            campaign.sendStatus === NewsletterSendStatus.scheduled ?
              (campaign.scheduledAt?.getTime() ?? 0)
            : 0;

          await this.queues.addPrepare(
            id,
            generation,
            Math.max(0, at - Date.now())
          );
        }
        break;
      }

      default:
        throw new SendRefused('Dieser Versand kann nicht fortgesetzt werden');
    }

    return this.existing(id);
  }

  /** Recovery, a job for every waiting row, then the completion check. */
  private async restart(id: string) {
    await this.recover(id);

    let cursor: string | undefined;

    for (;;) {
      const rows = await this.prisma.newsletterDelivery.findMany({
        where: { campaignId: id, state: NewsletterDeliveryState.pending },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      if (!rows.length) {
        break;
      }

      // A job that still exists keeps its id and is not doubled.
      await this.queues.addMails(rows.map(row => row.id));
      cursor = rows[rows.length - 1].id;
    }

    await this.completionCheck(id);
  }

  /**
   * Applies the last two rows of the state table once no row waits or is in
   * flight. The updates are conditional, so concurrent checks are harmless.
   */
  async completionCheck(id: string, now = new Date()) {
    const open = await this.prisma.newsletterDelivery.count({
      where: {
        campaignId: id,
        state: {
          in: [
            NewsletterDeliveryState.pending,
            NewsletterDeliveryState.sending,
          ],
        },
      },
    });

    if (open) {
      return false;
    }

    await this.prisma.newsletterCampaign.updateMany({
      where: { id, sendStatus: NewsletterSendStatus.sending },
      data: { sendStatus: NewsletterSendStatus.sent, finishedAt: now },
    });
    await this.prisma.newsletterCampaign.updateMany({
      where: {
        id,
        sendStatus: NewsletterSendStatus.canceled,
        startedAt: { not: null },
        finishedAt: null,
      },
      data: { finishedAt: now },
    });

    return true;
  }

  /**
   * Rows left `sending` by a worker that died. Without a live job, the row
   * may have gone out (P11): it becomes `unknown`, its claim its `sentAt`.
   * A row whose job still exists is left to it: BullMQ's stall check reruns
   * the job, which settles the row itself.
   */
  async recover(id: string, now = new Date()) {
    const stranded = await this.prisma.newsletterDelivery.findMany({
      where: {
        campaignId: id,
        state: NewsletterDeliveryState.sending,
        modifiedAt: { lt: new Date(now.getTime() - STRANDED_AFTER_MS) },
      },
      select: { id: true, modifiedAt: true },
    });

    for (const row of stranded) {
      if (LIVE_JOB_STATES.has(await this.queues.mailJobState(row.id))) {
        continue;
      }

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
    }
  }

  /**
   * Lost Redis data, the one case BullMQ cannot report (§6.4). The job
   * lookups keep a long queue from reading as stalled.
   */
  async sendAlert(
    campaign: Pick<
      NewsletterCampaign,
      'id' | 'sendStatus' | 'sendGeneration' | 'scheduledAt' | 'modifiedAt'
    >,
    now = new Date()
  ): Promise<NewsletterSendAlert | null> {
    const since = (date: Date) => now.getTime() - date.getTime();

    if (campaign.sendStatus === NewsletterSendStatus.scheduled) {
      if (
        !campaign.scheduledAt ||
        since(campaign.scheduledAt) <= ALERT_AFTER_MS
      ) {
        return null;
      }

      const state = await this.queues.prepareJobState(
        campaign.id,
        campaign.sendGeneration
      );

      return state === 'missing' || state === 'failed' ?
          NewsletterSendAlert.overdue
        : null;
    }

    if (
      campaign.sendStatus !== NewsletterSendStatus.preparing &&
      campaign.sendStatus !== NewsletterSendStatus.sending
    ) {
      return null;
    }

    if (since(campaign.modifiedAt) < ALERT_AFTER_MS) {
      return null;
    }

    const latest = await this.prisma.newsletterDelivery.findFirst({
      where: { campaignId: campaign.id },
      orderBy: { modifiedAt: 'desc' },
      select: { modifiedAt: true },
    });

    if (latest && since(latest.modifiedAt) < ALERT_AFTER_MS) {
      return null;
    }

    if (campaign.sendStatus === NewsletterSendStatus.preparing) {
      const state = await this.queues.prepareJobState(
        campaign.id,
        campaign.sendGeneration
      );

      return LIVE_JOB_STATES.has(state) ? null : NewsletterSendAlert.stalled;
    }

    const oldest = await this.prisma.newsletterDelivery.findFirst({
      where: {
        campaignId: campaign.id,
        state: {
          in: [
            NewsletterDeliveryState.pending,
            NewsletterDeliveryState.sending,
          ],
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });

    // No open row: the completion check was missed; resume runs it.
    if (!oldest) {
      return NewsletterSendAlert.stalled;
    }

    return LIVE_JOB_STATES.has(await this.queues.mailJobState(oldest.id)) ? null
      : NewsletterSendAlert.stalled;
  }
}
