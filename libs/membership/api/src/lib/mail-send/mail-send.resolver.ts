import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
  MailChannel,
  MailLogState,
  MailSendJobRecipientState,
  PrismaClient,
} from '@prisma/client';
import {
  canReceiveLetters,
  formatAddressLines,
  LetterAddress,
  LetterLogSyncService,
} from '@wepublish/letter/api';
import { bounceReasonOf } from '@wepublish/mail/api';
import {
  actorOf,
  AuthSession,
  CurrentUser,
} from '@wepublish/authentication/api';
import { Permissions } from '@wepublish/permissions/api';
import { CanGetMailLogs, CanSendMailTemplates } from '@wepublish/permissions';
import {
  EmailEvidenceModel,
  EmailQualityRefreshModel,
  MailAudienceInput,
  MailLogFilter,
  MailAndLetterLogSyncModel,
  MailSendJobInput,
  MailSendJobModel,
  MailSendPreviewInput,
  MailSendPreviewModel,
  MailSendRecipientPreview,
  PaginatedMailLog,
  PaginatedMailSendJob,
  PaginatedMailSendJobRecipient,
  PaginatedMailSendRecipient,
} from './mail-send.model';
import { MailSendJobService } from './mail-send-job.service';
import {
  emailSegmentOf,
  MailSendRecipientService,
} from './mail-send-recipient.service';
import { MailLogSyncService } from './mail-log-sync.service';
import { EmailQualityService } from '../email-quality/email-quality.service';
import { EmailEvidenceService } from './email-evidence.service';
import { SuppressionSyncService } from './suppression-sync.service';

/**
 * `MailLogTemplate` and `MailLogRecipient` expose only these fields, so there is
 * nothing to gain from loading the rest of the row — and plenty to lose:
 * templates carry their full html/text body, users their password hash.
 */
/**
 * The states whose payload can explain why a mail did not arrive. A rejected
 * mail carries its reason in `error` already.
 */
const STATES_WITH_BOUNCE_REASON = new Set<MailLogState>([
  MailLogState.bounced,
  MailLogState.deferred,
]);

const mailLogTemplateSelect = { select: { id: true, name: true } } as const;

const mailLogRecipientSelect = {
  select: { id: true, email: true, name: true, firstName: true },
} as const;

@Resolver()
export class MailSendResolver {
  constructor(
    private prisma: PrismaClient,
    private mailSendJobService: MailSendJobService,
    private recipientService: MailSendRecipientService,
    private mailLogSyncService: MailLogSyncService,
    private emailQualityService: EmailQualityService,
    private emailEvidenceService: EmailEvidenceService,
    private suppressionSyncService: SuppressionSyncService,
    private letterLogSyncService: LetterLogSyncService
  ) {}

  @Permissions(CanSendMailTemplates)
  @Query(() => MailSendRecipientPreview, {
    description: `Preview how many recipients an audience resolves to`,
  })
  async mailSendRecipientPreview(
    @Args('audience') audience: MailAudienceInput,
    @Args('channel', { type: () => MailChannel, nullable: true })
    channel?: MailChannel
  ): Promise<MailSendRecipientPreview> {
    const [count, userCount, withoutAddressCount, segments] = await Promise.all(
      [
        this.recipientService.count(audience, channel),
        this.recipientService.countUsers(audience),
        this.recipientService.countWithoutAddress(audience, channel),
        this.recipientService.countUsersBySegment(audience),
      ]
    );

    return {
      count,
      userCount,
      withoutAddressCount,
      segments,
      allowsSubscriptionTemplates:
        this.recipientService.allowsSubscriptionTemplates(audience),
    };
  }

  @Permissions(CanSendMailTemplates)
  @Query(() => PaginatedMailSendRecipient, {
    description: `The concrete recipients an audience resolves to`,
  })
  async mailSendRecipients(
    @Args('audience') audience: MailAudienceInput,
    @Args('skip', { type: () => Int, nullable: true }) skip = 0,
    @Args('take', { type: () => Int, nullable: true }) take = 50,
    @Args('channel', { type: () => MailChannel, nullable: true })
    channel?: MailChannel
  ): Promise<PaginatedMailSendRecipient> {
    const boundedTake = Math.min(take, 100);

    const [totalCount, recipients, patterns] = await Promise.all([
      this.recipientService.count(audience, channel),
      this.recipientService.resolvePreviewPage(
        audience,
        skip,
        boundedTake + 1,
        channel
      ),
      this.recipientService.placeholderPatterns(),
    ]);

    const rows = recipients.map(({ user, subscription }) => ({
      // A user can match more than once (one row per subscription).
      id: `${user.id}:${subscription?.id ?? ''}`,
      userId: user.id,
      email: user.email,
      name: user.name,
      firstName: user.firstName,
      subscriptionId: subscription?.id ?? null,
      memberPlanName:
        (subscription?.memberPlan as { name?: string } | undefined)?.name ??
        null,
      hasAddress: canReceiveLetters(user),
      emailSegment: emailSegmentOf(user, patterns),
    }));

    return this.paginate(rows, totalCount, skip, boundedTake);
  }

  @Permissions(CanSendMailTemplates)
  @Query(() => [String], {
    description: `Placeholders a template uses that would render empty for the given send (empty = none missing)`,
  })
  async mailTemplateMissingPlaceholders(
    @Args('templateId') templateId: string,
    @Args('withSubscriptionData', { type: () => Boolean })
    withSubscriptionData: boolean,
    @Args('channel', {
      type: () => MailChannel,
      nullable: true,
      description: 'The version to check; the email when left out.',
    })
    channel?: MailChannel | null
  ): Promise<string[]> {
    return this.mailSendJobService.missingPlaceholders(
      templateId,
      withSubscriptionData,
      channel ?? MailChannel.mail
    );
  }

  @Permissions(CanSendMailTemplates)
  @Query(() => MailSendPreviewModel, {
    description: `Render a saved template for one recipient of an audience, exactly as the send would compose it`,
  })
  async mailSendPreview(
    @Args('input') input: MailSendPreviewInput
  ): Promise<MailSendPreviewModel> {
    const [result, patterns] = await Promise.all([
      this.mailSendJobService.previewForAudience(input),
      this.recipientService.placeholderPatterns(),
    ]);

    return {
      subject: result.subject,
      html: result.html,
      text: result.text,
      pdf: result.pdf,
      attachments: result.attachments,
      recipient:
        result.recipient ?
          {
            id: `${result.recipient.user.id}:${
              result.recipient.subscription?.id ?? ''
            }`,
            userId: result.recipient.user.id,
            email: result.recipient.user.email,
            name: result.recipient.user.name,
            firstName: result.recipient.user.firstName,
            subscriptionId: result.recipient.subscription?.id ?? null,
            memberPlanName:
              (
                result.recipient.subscription?.memberPlan as
                  { name?: string } | undefined
              )?.name ?? null,
            hasAddress: canReceiveLetters(result.recipient.user),
            emailSegment: emailSegmentOf(result.recipient.user, patterns),
          }
        : null,
    };
  }

  @Permissions(CanSendMailTemplates)
  @Mutation(() => MailSendJobModel, {
    description: `Manually send a mail template to a single user, as an email or a letter. Sends one message to this one user right away.`,
  })
  async sendMailTemplateToUser(
    @CurrentUser() session: AuthSession,
    @Args('templateId') templateId: string,
    @Args('userId') userId: string,
    @Args('channel', {
      type: () => MailChannel,
      nullable: true,
      description: `The channel to send on; an email when left out`,
    })
    channel?: MailChannel | null
  ): Promise<MailSendJobModel> {
    return this.withTemplate(
      this.mailSendJobService.sendToUser(
        templateId,
        userId,
        actorOf(session).userId,
        channel ?? MailChannel.mail
      )
    );
  }

  @Permissions(CanSendMailTemplates)
  @Mutation(() => MailSendJobModel, {
    description: `Start a background job that begins at once to send a mail template to We.Publish accounts: every recipient of the audience. Not for a newsletter: it goes to its subscribers from Mailchimp (publishNewsletterCampaign saves it there as a draft). What is sent cannot be called back. Before calling it, run mailSendRecipientPreview with the same audience and channel, tell the person its count (messages) and userCount (people), and wait for their yes. A letter send (channel letter) is refused before anything is queued while no letter integration is set up (letterChannelAvailable false), and it skips the withoutAddressCount people without a postal address: tell the person that number too.`,
  })
  async createMailSendJob(
    @CurrentUser() session: AuthSession,
    @Args('input') input: MailSendJobInput
  ): Promise<MailSendJobModel> {
    return this.withTemplate(
      this.mailSendJobService.createJob(input, actorOf(session).userId)
    );
  }

  @Permissions(CanGetMailLogs)
  @Query(() => MailSendJobModel, {
    nullable: true,
    description: `A single mail send job (for progress polling)`,
  })
  async mailSendJob(@Args('id') id: string) {
    return this.prisma.mailSendJob.findUnique({
      where: { id },
      include: { mailTemplate: mailLogTemplateSelect },
    });
  }

  @Permissions(CanGetMailLogs)
  @Query(() => PaginatedMailSendJob, {
    description: `Paginated list of mail send jobs`,
  })
  async mailSendJobs(
    @Args('skip', { type: () => Int, nullable: true }) skip = 0,
    @Args('take', { type: () => Int, nullable: true }) take = 20
  ): Promise<PaginatedMailSendJob> {
    const boundedTake = Math.min(take, 100);

    const [totalCount, jobs] = await Promise.all([
      this.prisma.mailSendJob.count(),
      this.prisma.mailSendJob.findMany({
        include: { mailTemplate: mailLogTemplateSelect },
        skip,
        take: boundedTake + 1,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return this.paginate(jobs, totalCount, skip, boundedTake);
  }

  @Permissions(CanGetMailLogs)
  @Query(() => PaginatedMailSendJobRecipient, {
    description: `The planned mails of a send job and where each of them stands`,
  })
  async mailSendJobRecipients(
    @Args('jobId') jobId: string,
    @Args('state', {
      type: () => MailSendJobRecipientState,
      nullable: true,
    })
    state: MailSendJobRecipientState | undefined,
    @Args('skip', { type: () => Int, nullable: true }) skip = 0,
    @Args('take', { type: () => Int, nullable: true }) take = 50
  ): Promise<PaginatedMailSendJobRecipient> {
    const boundedTake = Math.min(take, 100);
    // An absent state means every state — `state: null` would match nothing.
    const where = { jobId, ...(state ? { state } : {}) };

    const [totalCount, entries] = await Promise.all([
      this.prisma.mailSendJobRecipient.count({ where }),
      this.prisma.mailSendJobRecipient.findMany({
        where,
        include: {
          user: true,
          subscription: { include: { memberPlan: true } },
        },
        skip,
        take: boundedTake + 1,
        orderBy: { position: 'asc' },
      }),
    ]);

    const rows = entries.map(entry => ({
      id: entry.id,
      position: entry.position,
      state: entry.state,
      attempts: entry.attempts,
      error: entry.error,
      sentAt: entry.sentAt,
      mailLogId: entry.mailLogId,
      user: entry.user,
      memberPlanName: entry.subscription?.memberPlan?.name ?? null,
    }));

    return this.paginate(rows, totalCount, skip, boundedTake);
  }

  @Permissions(CanSendMailTemplates)
  @Mutation(() => MailSendJobModel, {
    description: `Continue a send job that stopped early. Recipients already sent are skipped; it sends to every recipient still open (totalCount minus sentCount, failedCount and sendingCount), with retryUnfinished also to the failed and sending ones again. Before calling it, read the job with mailSendJob, tell the person how many that is, and wait for their yes.`,
  })
  async resumeMailSendJob(
    @Args('id') id: string,
    @Args('retryUnfinished', { type: () => Boolean, nullable: true })
    retryUnfinished = false
  ): Promise<MailSendJobModel> {
    return this.withTemplate(
      this.mailSendJobService.resumeJob(id, retryUnfinished)
    );
  }

  @Permissions(CanSendMailTemplates)
  @Mutation(() => MailSendJobModel, {
    description: `Stop a running send job. Unsent recipients stay open and can be continued.`,
  })
  async cancelMailSendJob(@Args('id') id: string): Promise<MailSendJobModel> {
    return this.withTemplate(this.mailSendJobService.cancelJob(id));
  }

  @Permissions(CanGetMailLogs)
  @Query(() => PaginatedMailLog, {
    description: `Paginated list of sent mails`,
  })
  async mailLogs(
    @Args('filter', { type: () => MailLogFilter, nullable: true })
    filter: MailLogFilter | undefined,
    @Args('skip', { type: () => Int, nullable: true }) skip = 0,
    @Args('take', { type: () => Int, nullable: true }) take = 20
  ): Promise<PaginatedMailLog> {
    const boundedTake = Math.min(take, 100);
    const where = {
      mailTemplateId: filter?.mailTemplateId,
      recipientID: filter?.recipientId,
      state: filter?.state,
      type: filter?.type,
      channel: filter?.channel,
      mailSendJobId: filter?.mailSendJobId,
      subscriptionId: filter?.subscriptionId,
      invoiceId: filter?.invoiceId,
    };

    const [totalCount, logs] = await Promise.all([
      this.prisma.mailLog.count({ where }),
      this.prisma.mailLog.findMany({
        where,
        include: {
          mailTemplate: mailLogTemplateSelect,
          recipient: mailLogRecipientSelect,
        },
        skip,
        take: boundedTake + 1,
        orderBy: [{ sentDate: 'desc' }, { id: 'desc' }],
      }),
    ]);

    const rows = logs.map(log => ({
      ...log,
      // Flattened for display: the snapshot is only ever read as one line.
      address:
        log.addressSnapshot ?
          formatAddressLines(
            log.addressSnapshot as unknown as LetterAddress
          ).join(', ')
        : null,
      // A bounce leaves no error behind when it comes in; what the provider
      // said about it is read from the payload, so it follows the state.
      error:
        log.error ??
        (STATES_WITH_BOUNCE_REASON.has(log.state) ?
          bounceReasonOf(log.mailData)
        : null),
    }));

    return this.paginate(rows, totalCount, skip, boundedTake);
  }

  @Permissions(CanGetMailLogs)
  @Mutation(() => MailAndLetterLogSyncModel, {
    description: `Ask the mail provider and the letter provider for the current delivery state of mails and letters that are still open. Complements the provider webhooks, which are not reachable in local development.`,
  })
  async syncMailLogStates(
    @Args('limit', { type: () => Int, nullable: true }) limit?: number
  ): Promise<MailAndLetterLogSyncModel> {
    // One provider being down is no reason to leave the other unasked.
    const [mails, letters] = await Promise.allSettled([
      this.mailLogSyncService.syncOpenStates(limit ?? undefined),
      this.letterLogSyncService.syncOpenStates(limit ?? undefined),
    ]);

    if (mails.status === 'rejected') {
      throw mails.reason;
    }

    if (letters.status === 'rejected') {
      throw letters.reason;
    }

    return {
      checked: mails.value.checked,
      updated: mails.value.updated,
      lettersChecked: letters.value.checked,
      lettersUpdated: letters.value.updated,
    };
  }

  @Permissions(CanGetMailLogs)
  @Mutation(() => EmailQualityRefreshModel, {
    description: `Pull late delivery states from the mail provider, then re-evaluate everyone's email quality. The nightly job does the same; this is for looking at a campaign's result now.`,
  })
  async refreshEmailQuality(): Promise<EmailQualityRefreshModel> {
    return this.emailQualityService.runAlone(async () => {
      const synced = await this.mailLogSyncService.syncOpenStates();
      // The suppression lists are read whole, so a failure here is the
      // provider's and the recompute is still worth running.
      await this.suppressionSyncService
        .syncSuppressions()
        .catch(() => undefined);
      const { recomputed } = await this.emailQualityService.recomputeAll();

      return { ...synced, recomputed };
    });
  }

  @Permissions(CanGetMailLogs)
  @Query(() => EmailEvidenceModel, {
    description: `Where the email status comes from: whether and when the mail provider reported anything. The editor warns when no provider evidence arrived for a while.`,
  })
  async emailEvidence(): Promise<EmailEvidenceModel> {
    return this.emailEvidenceService.summary();
  }

  private paginate<T extends { id: string }>(
    rows: T[],
    totalCount: number,
    skip: number,
    take: number
  ) {
    const nodes = rows.slice(0, take);

    return {
      nodes,
      totalCount,
      pageInfo: {
        hasPreviousPage: Boolean(skip),
        hasNextPage: rows.length > nodes.length,
        startCursor: nodes[0]?.id,
        endCursor: nodes[nodes.length - 1]?.id,
      },
    };
  }

  private async withTemplate<T extends { mailTemplateId: string }>(
    jobPromise: Promise<T>
  ) {
    const job = await jobPromise;
    const mailTemplate = await this.prisma.mailTemplate.findUnique({
      where: { id: job.mailTemplateId },
      select: { id: true, name: true },
    });

    return { ...job, mailTemplate };
  }
}
