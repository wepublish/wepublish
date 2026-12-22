import {
  MailChannel,
  PrismaClient,
  SettingMailProvider,
  UserEvent,
} from '@prisma/client';
import { BaseMailProvider } from './mail-provider/base-mail-provider';
import {
  MailProviderTransientError,
  SendMailProps,
  SendMailResult,
} from './mail-provider/mail-provider.interface';

import { Injectable, Logger } from '@nestjs/common';
import { MailController, MailControllerConfig } from './mail.controller';
import { NamespacedCache } from '@wepublish/kv-ttl-cache/api';
import { SecretCrypto } from '@wepublish/settings/api';
import {
  composeMail,
  enrichTemplateData,
  MailTemplateContent,
  renderTemplate,
} from './mail-renderer';
import {
  matchesPlaceholderEmail,
  parsePlaceholderEmailPatterns,
  PLACEHOLDER_EMAIL_PATTERNS_SETTING,
} from '@wepublish/utils/api';
import {
  BuildMailDataOptions,
  EMPTY_PURL_DATA,
  MailData,
  PurlProvider,
  PurlData,
  SAMPLE_JWT,
  SAMPLE_PURL_DATA,
  sanitizeRecipient,
} from './mail-data';
import { EmailQualityRecorder } from './email-quality-recorder';
import { LetterSender } from './letter-sender';
import { requireTemplateVariant } from './template-variant';
import {
  loadAttachmentIds,
  MailAttachment,
  MailAttachmentError,
  MailAttachmentRenderer,
} from './mail-attachment';

export interface SendComposedMailProps {
  readonly mailTemplateId: string;
  readonly recipient: string;
  readonly mailLogID: string;
  readonly data: Record<string, any>;
  /**
   * Whether the documents attached to the template go along. On when left
   * out; account mails send without them.
   */
  readonly withAttachments?: boolean;
  readonly attachmentIds?: string[];
  /**
   * Ready-made files the caller sends along, after the template's own
   * documents — e.g. the payment provider's invoice pdf. Sent even when
   * `withAttachments` is off: that switch only concerns the template.
   */
  readonly attachments?: MailAttachment[];
  /**
   * Try again when the provider fails for a moment. Only for senders nobody
   * waits on (the nightly run): the retries take over a minute, longer than
   * a request may last.
   */
  readonly retryTransient?: boolean;
}

export interface SendComposedContentProps {
  readonly content: MailTemplateContent;
  /** Documents to attach, as chosen on the draft. */
  readonly attachmentIds?: string[];
  readonly recipient: string;
  readonly mailLogID: string;
  readonly data: Record<string, any>;
}

// LEGACY
export interface MailContextOptions {
  readonly defaultFromAddress: string;
  readonly defaultReplyToAddress?: string;
}

class MailContextConfig {
  private readonly ttl = 21600; // 6h
  private readonly crypto = new SecretCrypto();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly kv: NamespacedCache,
    private readonly id: string
  ) {}

  private async load(): Promise<SettingMailProvider | null> {
    await this.prisma.settingMailProvider.update({
      where: { id: this.id },
      data: { lastLoadedAt: new Date() },
    });
    const config = await this.prisma.settingMailProvider.findUnique({
      where: {
        id: this.id,
      },
    });

    if (!config) {
      return null;
    }

    let decryptedApiKey: string | null = null;
    if (config.apiKey) {
      try {
        decryptedApiKey = this.crypto.decrypt(config.apiKey);
      } catch (e) {
        console.error(e);
        throw new Error(
          `Failed to decrypt apikey for Mail provider setting ${this.id}`
        );
      }
    }
    let decryptedWebhookEndpointSecret: string | null = null;
    if (config.webhookEndpointSecret) {
      try {
        decryptedWebhookEndpointSecret = this.crypto.decrypt(
          config.webhookEndpointSecret
        );
      } catch (e) {
        console.error(e);
        throw new Error(
          `Failed to decrypt webhookEndpointSecret for Mail provider setting ${this.id}`
        );
      }
    }

    return {
      ...config,
      apiKey: decryptedApiKey,
      webhookEndpointSecret: decryptedWebhookEndpointSecret,
    };
  }

  async getFromCache(): Promise<SettingMailProvider | null> {
    return this.kv.getOrLoadNs<SettingMailProvider | null>(
      `settings:mailprovider`,
      `${this.id}`,
      () => this.load(),
      this.ttl
    );
  }

  async getConfig(): Promise<SettingMailProvider | null> {
    return await this.getFromCache();
  }
}

export interface MailContextInterface {
  sendMail(opts: MailControllerConfig): Promise<void>;
}

export interface MailContextProps {
  readonly mailProvider: BaseMailProvider;
  readonly prisma: PrismaClient;
  readonly kv: NamespacedCache;
  readonly jwtGenerator: (userId: string) => Promise<string>;
  readonly purlProvider?: PurlProvider;
  readonly emailQualityRecorder?: EmailQualityRecorder;
  /** Prints automated mails for users in letter mode; absent without letters. */
  readonly letterSender?: LetterSender;
  /** Renders the documents attached to templates; absent without letters. */
  readonly attachmentRenderer?: MailAttachmentRenderer;
  /**
   * The waits before each new attempt when the provider fails for a moment
   * ({@link MailProviderTransientError}); one attempt more than waits.
   */
  readonly sendRetryDelaysMs?: readonly number[];
}

/**
 * About a minute in all: long enough for a provider hiccup or a rate limit to
 * pass, short enough that a real outage still stops the run soon.
 */
const SEND_RETRY_DELAYS_MS = [5_000, 15_000, 45_000];

@Injectable()
export class MailContext implements MailContextInterface {
  mailProvider: BaseMailProvider;
  prisma: PrismaClient;
  kv: NamespacedCache;
  jwtGenerator: (userId: string) => Promise<string>;
  purlProvider?: PurlProvider;
  emailQualityRecorder?: EmailQualityRecorder;
  letterSender?: LetterSender;
  attachmentRenderer?: MailAttachmentRenderer;
  private readonly sendRetryDelaysMs: readonly number[];
  private readonly logger = new Logger('MailContext');

  constructor(props: MailContextProps) {
    this.mailProvider = props.mailProvider;
    this.prisma = props.prisma;
    this.kv = props.kv;
    this.jwtGenerator = props.jwtGenerator;
    this.purlProvider = props.purlProvider;
    this.emailQualityRecorder = props.emailQualityRecorder;
    this.letterSender = props.letterSender;
    this.attachmentRenderer = props.attachmentRenderer;
    this.sendRetryDelaysMs = props.sendRetryDelaysMs ?? SEND_RETRY_DELAYS_MS;
  }

  /** The login code and QR code a preview or a test mail shows. */
  async samplePurlData(): Promise<PurlData> {
    return this.purlProvider?.samplePurl() ?? SAMPLE_PURL_DATA;
  }

  async buildMailData({
    recipient,
    optionalData,
    jwtOverride,
    mode,
    purlOrigin = 'mail',
    mintJwt = true,
    mintPurl = true,
  }: BuildMailDataOptions): Promise<MailData> {
    const user = sanitizeRecipient(recipient) as Record<string, unknown> & {
      id: string;
    };

    let jwt = SAMPLE_JWT;
    let purl: PurlData;

    if (mode === 'preview') {
      purl = await this.samplePurlData();
    } else {
      jwt = jwtOverride ?? (mintJwt ? await this.jwtGenerator(user.id) : '');

      if (!mintPurl) {
        purl = EMPTY_PURL_DATA;
      } else if (this.purlProvider) {
        purl = await this.purlProvider.purlFor(user.id, purlOrigin);
      } else {
        this.logger.warn(
          'No PurlProvider configured; login code placeholders render empty.'
        );
        purl = EMPTY_PURL_DATA;
      }
    }

    return {
      user,
      optional: optionalData,
      jwt,
      currentDate: new Date(),
      ...purl,
    };
  }

  async getPlaceholderEmailPatterns(): Promise<string[]> {
    return this.kv.getOrLoadNs(
      'placeholder-email',
      'patterns',
      async () => {
        const setting = await this.prisma.setting.findUnique({
          where: { name: PLACEHOLDER_EMAIL_PATTERNS_SETTING },
        });

        return parsePlaceholderEmailPatterns(setting?.value);
      },
      60
    );
  }

  async isPlaceholderEmail(email: string | null | undefined): Promise<boolean> {
    if (!email) {
      return false;
    }

    return matchesPlaceholderEmail(
      email,
      await this.getPlaceholderEmailPatterns()
    );
  }

  async sendMail(
    opts: Omit<MailControllerConfig, 'mailTemplateId'> & {
      mailTemplateId: string | null;
    }
  ) {
    if (opts.mailTemplateId) {
      await new MailController(
        this.prisma as PrismaClient,
        this,
        opts as MailControllerConfig
      ).sendMail();
    }
  }

  /**
   * Compose the mail locally from the stored template (subject, html, text)
   * and send the fully-composed message to the mail provider. The provider's
   * own template engine is not used.
   */
  async sendComposedMail({
    mailTemplateId,
    recipient,
    data,
    mailLogID,
    withAttachments = true,
    attachmentIds,
    attachments: extraAttachments = [],
    retryTransient = false,
  }: SendComposedMailProps): Promise<{
    subject: string;
    providerMessageID?: string;
  }> {
    if (!this.mailProvider) {
      throw new Error('MailProvider is not set!');
    }

    const template = await requireTemplateVariant(
      this.prisma as PrismaClient,
      mailTemplateId,
      MailChannel.mail
    );

    const config = await new MailContextConfig(
      this.prisma,
      this.kv,
      this.mailProvider.id
    ).getConfig();

    const composed = composeMail(template, data);
    // Rendered before anything is handed over: a mail whose documents cannot
    // be rendered fails as a whole rather than going out without them.
    const attachments = [
      ...(await this.renderAttachments(
        withAttachments ?
          (attachmentIds ??
            (await loadAttachmentIds(
              this.prisma as PrismaClient,
              mailTemplateId,
              MailChannel.mail
            )))
        : [],
        data
      )),
      ...extraAttachments,
    ];

    const result = await this.sendWithRetry(
      {
        mailLogID,
        recipient,
        replyToAddress: config?.replyToAddress ?? config?.fromAddress ?? '',
        subject: composed.subject,
        message: composed.message,
        messageHtml: composed.messageHtml,
        ...(attachments.length ? { attachments } : {}),
      },
      retryTransient ? this.sendRetryDelaysMs : []
    );

    return {
      subject: renderTemplate(
        template.subject,
        enrichTemplateData({
          ...data,
          jwt: SAMPLE_JWT,
          ...(data['purlCode'] ? SAMPLE_PURL_DATA : {}),
        })
      ),
      providerMessageID: result?.providerMessageID,
    };
  }

  /**
   * Compose ad-hoc content (not a stored template) locally and send it. Used
   * for test mails from the editor, where the draft isn't saved yet.
   */
  async sendComposedContent({
    content,
    attachmentIds = [],
    recipient,
    data,
    mailLogID,
  }: SendComposedContentProps): Promise<{ providerMessageID?: string }> {
    if (!this.mailProvider) {
      throw new Error('MailProvider is not set!');
    }

    const config = await new MailContextConfig(
      this.prisma,
      this.kv,
      this.mailProvider.id
    ).getConfig();

    const composed = composeMail(content, data);
    const attachments = await this.renderAttachments(attachmentIds, data);

    const result = await this.mailProvider.sendMail({
      mailLogID,
      recipient,
      replyToAddress: config?.replyToAddress ?? config?.fromAddress ?? '',
      subject: composed.subject,
      message: composed.message,
      messageHtml: composed.messageHtml,
      ...(attachments.length ? { attachments } : {}),
    });

    return { providerMessageID: result?.providerMessageID };
  }

  /**
   * Sends through the provider and tries again after each of `delaysMs` when
   * it fails for a moment, so one hiccup does not stop a run of many mails
   * (the nightly renewals). Any other error, a refused recipient included,
   * goes straight to the caller. A send that timed out may have been taken
   * after all; that rare duplicate is the price of not leaving the remaining
   * mails until the next night.
   */
  private async sendWithRetry(
    props: SendMailProps,
    delaysMs: readonly number[]
  ): Promise<SendMailResult> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.mailProvider.sendMail(props);
      } catch (error) {
        const delay = delaysMs[attempt];

        if (
          !(error instanceof MailProviderTransientError) ||
          delay === undefined
        ) {
          throw error;
        }

        this.logger.warn(
          `Mail to ${props.recipient} failed for a moment, trying again in ${delay / 1000} s: ${error.message}`
        );
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  private async renderAttachments(
    documentIds: string[],
    data: Record<string, unknown>
  ): Promise<MailAttachment[]> {
    if (!documentIds.length) {
      return [];
    }

    if (!this.attachmentRenderer) {
      throw new MailAttachmentError(
        'This template has attachments, but nothing is set up to render them.'
      );
    }

    try {
      return await this.attachmentRenderer.render(documentIds, data);
    } catch (error) {
      throw new MailAttachmentError((error as Error).message, error);
    }
  }

  async getUserTemplateId(
    event: UserEvent,
    throwOnMissing: true
  ): Promise<string>;
  async getUserTemplateId(
    event: UserEvent,
    throwOnMissing?: false
  ): Promise<string | null>;
  async getUserTemplateId(
    event: UserEvent,
    throwOnMissing = true
  ): Promise<string | null> {
    const userFlowMail = await this.prisma.userFlowMail.findUnique({
      where: {
        event,
      },
      include: {
        mailTemplate: true,
      },
    });

    // Return null if no mailtemplate is defined and function is not called "throwOnMissing"
    if (!throwOnMissing) {
      return userFlowMail?.mailTemplate?.id || null;
    }

    if (!userFlowMail) {
      throw new Error(`No UserFlowMail defined for event ${event}`);
    }

    if (!userFlowMail.mailTemplate) {
      throw new Error(`No email template defined for event ${event}`);
    }

    return userFlowMail.mailTemplate.id;
  }

  /**
   * Ids of every mail template referenced by a subscription interval, a user
   * flow mail or a gift code offer.
   *
   * Selects the foreign key rather than joining the template: only the id is
   * ever read, and joining pulled each row's full `htmlContent`/`textContent`
   * along with it.
   */
  async getUsedTemplateIdentifiers(): Promise<string[]> {
    const [intervals, userFlowMails, giftCodeOffers] = await Promise.all([
      this.prisma.subscriptionInterval.findMany({
        select: {
          mailTemplateId: true,
        },
      }),
      this.prisma.userFlowMail.findMany({
        select: {
          mailTemplateId: true,
        },
      }),
      this.prisma.giftCodeOffer.findMany({
        select: {
          purchaseMailTemplateId: true,
          redemptionMailTemplateId: true,
          orderMailTemplateId: true,
        },
      }),
    ]);

    return [
      ...intervals.flatMap(interval => interval.mailTemplateId ?? []),
      ...userFlowMails.flatMap(
        userFlowMail => userFlowMail.mailTemplateId ?? []
      ),
      ...giftCodeOffers.flatMap(offer => [
        ...(offer.purchaseMailTemplateId ? [offer.purchaseMailTemplateId] : []),
        ...(offer.redemptionMailTemplateId ?
          [offer.redemptionMailTemplateId]
        : []),
        ...(offer.orderMailTemplateId ? [offer.orderMailTemplateId] : []),
      ]),
    ];
  }
}
