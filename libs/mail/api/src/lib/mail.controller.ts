import { Logger } from '@nestjs/common';
import {
  EmailQualityEventSource,
  MailChannel,
  MailLogState,
  MailLogType,
  PrismaClient,
  User,
} from '@prisma/client';
import { v7 as uuidv7 } from 'uuid';
import {
  loadAttachmentIds,
  loadAttachmentPlaceholders,
  MailAttachment,
} from './mail-attachment';
import { MailContext } from './mail-context';
import {
  PurlOrigin,
  templateUsesJwt,
  templateUsesPurl,
  throwWhenRead,
} from './mail-data';
import { MailProviderRecipientError } from './mail-provider/mail-provider.interface';
import {
  qualityTypeForRejectReason,
  recordEmailQualitySafely,
} from './email-quality-recorder';
import { LetterDeliveryError, LetterRecipient } from './letter-sender';
import { resolveLetterRecipient } from './resolve-letter-recipient';
import { findTemplateVariant } from './template-variant';

export enum mailLogType {
  SubscriptionFlow,
  UserFlow,
  SystemMail,
  Manual,
  /** Mails about a gift code: bought, redeemed. */
  GiftCode,
}

/**
 * Mails someone is waiting for (login links, password resets and the other
 * account mails, and their tests). They go out without the template's
 * attachments, so they never wait on a document conversion; the editor does
 * not let such a template carry any.
 */
const SENT_WITHOUT_ATTACHMENTS = new Set([
  mailLogType.UserFlow,
  mailLogType.SystemMail,
]);

/** Map the internal send-type enum to the persisted MailLog origin. */
const MAIL_LOG_TYPE_MAP: Record<mailLogType, MailLogType> = {
  [mailLogType.SubscriptionFlow]: MailLogType.subscriptionFlow,
  [mailLogType.UserFlow]: MailLogType.userFlow,
  [mailLogType.SystemMail]: MailLogType.systemMail,
  [mailLogType.Manual]: MailLogType.manual,
  [mailLogType.GiftCode]: MailLogType.giftCode,
};

export type MailControllerConfig = {
  daysAwayFromEnding?: number | null;
  mailTemplateId: string;
  recipient: User;
  isRetry?: boolean;
  periodicJobRunDate?: Date | null;
  optionalData: Record<string, any>;
  mailType: mailLogType;
  /** Override the auto-generated login JWT with a custom token (e.g. password reset). */
  jwtOverride?: string;
  recipientEmailOverride?: string;
  /** Set for mails produced by a manual bulk send job. */
  mailSendJobId?: string | null;
  /**
   * What the mail is about, for the log: the subscription and, for an invoice
   * mail, the invoice. Said by the caller, never read out of `optionalData`,
   * whose keys differ from one template context to the next.
   */
  subscriptionId?: string | null;
  invoiceId?: string | null;
  /**
   * Id the mail log entry has to be written under. Passed in when the caller
   * needs to reference the entry regardless of how the delivery turns out.
   */
  mailLogId?: string;
  /**
   * This event is switched to letters: a recipient in letter mode gets it
   * printed instead of mailed. Only subscription-flow senders set it; a login
   * link or a password reset is no use on paper.
   */
  asLetter?: boolean;
  /**
   * The recipient the caller already resolved to paper (`null`: to mail),
   * when it had to decide before the send — the nightly job does, before it
   * asks the payment provider for the invoice. Skips the lookup here.
   */
  letterRecipient?: LetterRecipient | null;
  /**
   * A ready-made file that goes with the template on either channel, e.g. the
   * payment provider's invoice pdf: printed after the template in a letter,
   * attached after the template's own documents in a mail.
   */
  attachment?: MailAttachment;
  /**
   * Try again when the mail provider fails for a moment. Only the nightly
   * run sets it; a request cannot wait the minute the retries take.
   */
  retryTransient?: boolean;
};

/**
 * What a user row carries that no template may print. The password hash and
 * the TOTP secret are not among them: Prisma leaves those out of every query
 * (see `PrismaService`), so they never reach a template. These fields stay on
 * the row because the API needs them for authorization.
 */
const SECRET_FIELDS = new Set([
  'roleIDs',
  'totpEnabled',
  'totpExempt',
  'wepublishLoginSubject',
]);

/**
 * A copy of template data without a user's authorization fields, wherever a
 * user row ended up in it: the recipient, or a subscription's `user` relation
 * the nightly job hands in with the invoice. Only plain objects and arrays are
 * walked; dates, buffers and other instances are kept as they are.
 */
export function withoutSecrets<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(withoutSecrets) as T;
  }

  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_FIELDS.has(key))
        .map(([key, nested]) => [key, withoutSecrets(nested)])
    ) as T;
  }

  return value;
}

export class MailController {
  private logger = new Logger('MailController');

  constructor(
    private prismaService: PrismaClient,
    private mailContext: MailContext,
    private config: MailControllerConfig
  ) {}

  /**
   * Build a string uniquely identifying the email delivery
   * @returns the identification string
   */
  private generateMailIdentifier() {
    return `${this.config.mailType}-${
      this.config.periodicJobRunDate ?
        this.config.periodicJobRunDate.toISOString()
      : 'null'
    }-${this.config.daysAwayFromEnding}-${this.config.mailTemplateId}-${
      this.config.recipient.id
    }`;
  }

  /**
   * Get the number of mails with the specified MailIdentifier. Any number > 0
   * means the mail was already sent.
   * @returns number of mails with this identifier
   */
  private async checkIfMailIsSent(): Promise<number> {
    return this.prismaService.mailLog.count({
      where: {
        mailIdentifier: this.generateMailIdentifier(),
      },
    });
  }

  private async attachmentIds(
    channel: MailChannel
  ): Promise<string[] | undefined> {
    return this.mailContext.attachmentRenderer ?
        loadAttachmentIds(
          this.prismaService,
          this.config.mailTemplateId,
          channel
        )
      : undefined;
  }

  /**
   * Most senders hand over the user as they have it, often without the
   * address (login link, nightly flow mails, renewals). The address
   * placeholders must not depend on who sends, so a missing one is looked up.
   */
  private async recipientWithAddress(): Promise<User> {
    const recipient = this.config.recipient;

    if ('address' in recipient) {
      return recipient;
    }

    return {
      ...recipient,
      address: await this.prismaService.userAddress.findUnique({
        where: { userId: recipient.id },
      }),
    } as User;
  }

  /**
   * Build the data for passing it to the mail templates
   * @returns a HashMap of configuration data
   */
  private async buildData(purlOrigin: PurlOrigin, attachmentIds?: string[]) {
    // The words sent are the variant's (the template's own content columns are
    // a stale pre-variant copy), so only the variant and its documents say
    // whether the login link or code is shown. Without a variant the
    // placeholders are unknown: mint.
    const template = await findTemplateVariant(
      this.prismaService,
      this.config.mailTemplateId,
      purlOrigin === 'letter' ? MailChannel.letter : MailChannel.mail
    );
    const attachmentPlaceholders = await loadAttachmentPlaceholders(
      this.mailContext.attachmentRenderer,
      attachmentIds
    );

    // Cloned, so the caller's objects are not touched and no template sees a
    // user's authorization fields, nested ones included.
    return this.mailContext.buildMailData({
      recipient: withoutSecrets(
        JSON.parse(JSON.stringify(await this.recipientWithAddress()))
      ),
      optionalData: withoutSecrets(this.config.optionalData),
      jwtOverride: this.config.jwtOverride,
      mode: 'send',
      purlOrigin,
      mintJwt: !template || templateUsesJwt(template, attachmentPlaceholders),
      mintPurl: !template || templateUsesPurl(template, attachmentPlaceholders),
    });
  }

  /**
   * Send an email using a specific template with the configured mail provider.
   * This method stores an entry in the MailLog table for referencing and
   * re-trying the delivery.
   * @returns void
   */
  public async sendMail(): Promise<void> {
    if (this.config.isRetry && (await this.checkIfMailIsSent())) {
      this.logger.warn(
        `Mail with id <${this.generateMailIdentifier()}> is already sent. Skipping...`
      );

      return;
    }

    const mailLogId = this.config.mailLogId ?? uuidv7();
    const recipientEmail =
      this.config.recipientEmailOverride ?? this.config.recipient.email;

    if (await this.mailContext.isPlaceholderEmail(recipientEmail)) {
      this.logger.warn(
        `Recipient <${recipientEmail}> is a placeholder address. Suppressing mail template <${this.config.mailTemplateId}>.`
      );

      await this.writeLog(
        mailLogId,
        MailLogState.rejected,
        null,
        'PLACEHOLDER_EMAIL_SUPPRESSED'
      );

      return;
    }

    const letterRecipient = await this.resolveLetterRecipient();

    if (letterRecipient) {
      await this.sendAsLetter(mailLogId, letterRecipient);

      return;
    }

    const withAttachments = !SENT_WITHOUT_ATTACHMENTS.has(this.config.mailType);
    let subject: string | null = null;
    let providerMessageID: string | undefined;
    try {
      const attachmentIds =
        withAttachments ?
          await this.attachmentIds(MailChannel.mail)
        : undefined;

      ({ subject, providerMessageID } = await this.mailContext.sendComposedMail(
        {
          mailLogID: mailLogId,
          mailTemplateId: this.config.mailTemplateId,
          recipient: recipientEmail,
          data: await this.buildData('mail', attachmentIds),
          withAttachments,
          attachmentIds,
          ...(this.config.attachment && {
            attachments: [this.config.attachment],
          }),
          retryTransient: this.config.retryTransient ?? false,
        }
      ));
    } catch (error) {
      // A failed delivery must leave a trace too — otherwise the send job only
      // reports a count and the reason is lost outside the server log.
      await this.writeLog(
        mailLogId,
        MailLogState.rejected,
        subject,
        (error as Error).message
      );

      // Only a lasting refusal of this very address says something about it.
      const type =
        error instanceof MailProviderRecipientError ?
          qualityTypeForRejectReason(error.reason)
        : null;

      if (type) {
        const detail = (error as MailProviderRecipientError).reason;

        await recordEmailQualitySafely(
          this.mailContext.emailQualityRecorder,
          recorder =>
            recorder.recordMailSignals({
              mailLogId,
              userId: this.config.recipient.id,
              signals: [{ type, email: this.config.recipient.email, detail }],
              source: EmailQualityEventSource.send,
            })
        );
      }

      throw error;
    }

    await this.writeLog(
      mailLogId,
      MailLogState.submitted,
      subject,
      null,
      providerMessageID
    );
  }

  /**
   * Note that this mail is held back and why, without sending anything — e.g.
   * the invoice-creation mail whose invoice pdf the payment provider could
   * not render yet. The entry tells the editor why the reader is waiting and
   * tells the night sweep the mail is still owed. It carries no provider
   * message id: that is what sets it apart from a provider's own `deferred`,
   * a soft bounce the provider is still retrying.
   */
  public async recordDeferred(reason: string): Promise<void> {
    await this.writeLog(
      this.config.mailLogId ?? uuidv7(),
      MailLogState.deferred,
      null,
      reason
    );
  }

  /**
   * The user with their address when this send goes to paper, as the caller
   * decided or as `resolveLetterRecipient` decides now.
   */
  private resolveLetterRecipient(): Promise<LetterRecipient | null> {
    if (this.config.letterRecipient !== undefined) {
      return Promise.resolve(this.config.letterRecipient);
    }

    return resolveLetterRecipient({
      prisma: this.prismaService,
      letterSender: this.mailContext.letterSender,
      recipient: this.config.recipient,
      mailTemplateId: this.config.mailTemplateId,
      asLetter: this.config.asLetter,
      logger: this.logger,
    });
  }

  /**
   * Print instead of mail. The letter side writes the log entry, submitted or
   * rejected, under the same identifier a mail would get, so a retried run
   * recognises it.
   */
  private async sendAsLetter(
    mailLogId: string,
    recipient: LetterRecipient
  ): Promise<void> {
    try {
      await this.mailContext.letterSender!.sendLetter({
        mailTemplateId: this.config.mailTemplateId,
        recipient,
        data: await this.buildLetterData().catch(throwWhenRead),
        mailLogId,
        mailSendJobId: this.config.mailSendJobId,
        log: {
          mailIdentifier: this.generateMailIdentifier(),
          type: MAIL_LOG_TYPE_MAP[this.config.mailType],
          subscriptionId: this.config.subscriptionId ?? null,
          invoiceId: this.config.invoiceId ?? null,
        },
        ...(this.config.attachment && {
          attachment: {
            content: this.config.attachment.content,
            name: this.config.attachment.filename,
          },
        }),
      });
    } catch (error) {
      throw new LetterDeliveryError(
        `Letter <${mailLogId}> for <${this.config.recipient.email}> failed: ${
          (error as Error).message
        }`,
        error
      );
    }
  }

  private async buildLetterData() {
    return this.buildData(
      'letter',
      await this.attachmentIds(MailChannel.letter)
    );
  }

  private async writeLog(
    mailLogId: string,
    state: MailLogState,
    subject: string | null,
    error: string | null,
    providerMessageID?: string
  ): Promise<void> {
    try {
      await this.prismaService.mailLog.create({
        data: {
          id: mailLogId,
          recipient: {
            connect: {
              id: this.config.recipient.id,
            },
          },
          state,
          sentDate: new Date(),
          recipientEmail: this.config.recipient.email,
          mailProviderID: this.mailContext.mailProvider?.id || '',
          mailIdentifier: this.generateMailIdentifier(),
          type: MAIL_LOG_TYPE_MAP[this.config.mailType],
          subject,
          error,
          mailProviderMessageID: providerMessageID ?? null,
          mailTemplate: {
            connect: {
              id: this.config.mailTemplateId,
            },
          },
          ...(this.config.mailSendJobId ?
            { mailSendJob: { connect: { id: this.config.mailSendJobId } } }
          : {}),
          ...(this.config.subscriptionId ?
            { subscription: { connect: { id: this.config.subscriptionId } } }
          : {}),
          ...(this.config.invoiceId ?
            { invoice: { connect: { id: this.config.invoiceId } } }
          : {}),
        },
      });
    } catch (logError) {
      // Never let bookkeeping mask the delivery outcome.
      this.logger.error(
        `Could not write mail log <${mailLogId}>: ${
          (logError as Error).message
        }`
      );

      if (state !== MailLogState.rejected) {
        throw logError;
      }
    }
  }
}
