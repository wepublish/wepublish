import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LetterAddressPosition,
  MailChannel,
  MailTemplate,
  MailTemplateContext,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { FeaturesService } from '@wepublish/features/api';
import { v7 as uuidv7 } from 'uuid';
import {
  composeMail,
  convertMandrillPlaceholders,
  deriveComputedFields,
  deriveDateFormats,
  flattenMailData,
  MailContext,
  MailTemplateContent,
  SAMPLE_JWT,
} from '@wepublish/mail/api';
import {
  ATTACHABLE_MIME_TYPES,
  DocumentAttachmentRenderer,
  DOCX_MIME_TYPE,
  LetterAddress,
  LetterAddressError,
  LetterContext,
  MAX_ATTACHMENT_BYTES,
  MAX_TEMPLATE_ATTACHMENTS,
  toLetterAddress,
} from '@wepublish/letter/api';
import {
  assembleMailData,
  assembleSampleMailData,
  MailTemplateContextId,
  MAIL_TEMPLATE_CONTEXT_IDS,
  SAMPLE_GIFT_CODES,
  SAMPLE_LETTER_ADDRESS,
} from './mail-template-data';
import {
  MailTemplateInput,
  MailTemplateVariantInput,
} from './mail-template.model';

/**
 * Mail types that are a link to click: a login, a confirmed address. Printed
 * and posted they arrive days late and cannot be clicked, so they have no
 * letter version.
 */
const CONTEXTS_WITHOUT_LETTER: MailTemplateContext[] = [
  MailTemplateContext.account,
  MailTemplateContext.emailChange,
];

const KEEP_INSTEAD =
  'Rename it (for example with "old" in front) or change its description so nobody picks it by mistake.';

/** A letter that says what the email says and prints what the email attaches. */
const followsMailAttachments = (variant: MailTemplateVariantInput) =>
  variant.channel === MailChannel.letter &&
  !!variant.sameAsMail &&
  !variant.ownAttachments;

/**
 * The documents to store with a version, or nothing to leave them as they
 * are. A letter that prints what the email attaches keeps none of its own:
 * a document left there would be held on to without ever being printed.
 */
const ownAttachmentIds = (variant: MailTemplateVariantInput) =>
  followsMailAttachments(variant) ? [] : (variant.attachmentIds ?? undefined);

const attachmentRows = (
  attachmentIds: string[]
): Prisma.MailTemplateAttachmentUncheckedCreateWithoutVariantInput[] =>
  attachmentIds.map((documentId, position) => ({ documentId, position }));

/**
 * A version as it is stored: an email has no stationery, a letter no
 * plain-text alternative.
 */
const variantData = (variant: MailTemplateVariantInput) => {
  const isLetter = variant.channel === MailChannel.letter;
  // A letter that says what the email says keeps no copy of it, so the two
  // cannot drift apart.
  const sameAsMail = isLetter && !!variant.sameAsMail;

  return {
    channel: variant.channel,
    subject: sameAsMail ? '' : variant.subject,
    htmlContent: sameAsMail ? '' : variant.htmlContent,
    textContent: isLetter ? null : (variant.textContent ?? null),
    sameAsMail,
    // Only such a letter has the choice; any other version has its own list.
    ownAttachments: sameAsMail && !!variant.ownAttachments,
    letterLayoutId: isLetter ? (variant.letterLayoutId ?? null) : null,
  };
};

const keepsLetterLayout = (variant: MailTemplateVariantInput) =>
  variant.channel === MailChannel.letter &&
  variant.letterLayoutId === undefined;

export interface PreviewResult {
  subject: string;
  html: string;
  text?: string;
  attachments: { filename: string; pdf: string }[];
}

@Injectable()
export class MailTemplateService {
  constructor(
    private prisma: PrismaClient,
    private mailContext: MailContext,
    private letterContext: LetterContext,
    private features: FeaturesService,
    private attachments: DocumentAttachmentRenderer
  ) {}

  /** A template with what it says, and carries, on each channel it is written for. */
  async createMailTemplate(input: MailTemplateInput): Promise<MailTemplate> {
    if (!input.variants.length) {
      throw new BadRequestException(
        'A template needs at least one version to send.'
      );
    }

    await this.assertVariantsAllowed(input.variants, input.context, []);
    await this.assertAttachable(input.variants);

    return this.prisma.mailTemplate.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        context: input.context ?? null,
        variants: {
          create: input.variants.map(variant => ({
            ...variantData(variant),
            attachments: {
              create: attachmentRows(ownAttachmentIds(variant) ?? []),
            },
          })),
        },
      },
    });
  }

  /**
   * Save the shared fields and the versions handed in. A version left out is
   * left alone: the editor hides the letter while letters are switched off,
   * and saving then must not throw the letter away. Removing a version is
   * `deleteMailTemplateVariant`, which knows what still depends on it.
   * A version handed in without `attachmentIds` keeps its documents.
   */
  async updateMailTemplate(
    id: string,
    input: MailTemplateInput
  ): Promise<MailTemplate> {
    const [template, existing] = await Promise.all([
      this.prisma.mailTemplate.findUnique({
        where: { id },
        select: { context: true },
      }),
      this.prisma.mailTemplateVariant.findMany({
        where: { templateId: id },
        select: {
          channel: true,
          attachments: { select: { documentId: true } },
        },
      }),
    ]);

    if (!template) {
      throw new NotFoundException(
        `Mail template <${id}> not found. mailTemplates lists the existing ones.`
      );
    }

    await this.assertVariantsAllowed(
      input.variants,
      input.context === undefined ? template.context : input.context,
      existing.map(({ channel }) => channel)
    );
    await this.assertAttachable(input.variants, { id, versions: existing });

    return this.prisma.mailTemplate.update({
      where: { id },
      data: {
        name: input.name,
        description: input.description,
        context: input.context,
        variants: {
          upsert: input.variants.map(variant => {
            const attachmentIds = ownAttachmentIds(variant);

            return {
              where: {
                templateId_channel: {
                  templateId: id,
                  channel: variant.channel,
                },
              },
              create: {
                ...variantData(variant),
                attachments: { create: attachmentRows(attachmentIds ?? []) },
              },
              update: {
                ...variantData(variant),
                ...(keepsLetterLayout(variant) ?
                  { letterLayoutId: undefined }
                : {}),
                ...(attachmentIds ?
                  {
                    attachments: {
                      deleteMany: {},
                      create: attachmentRows(attachmentIds),
                    },
                  }
                : {}),
              },
            };
          }),
        },
      },
    });
  }

  private async assertVariantsAllowed(
    variants: MailTemplateVariantInput[],
    context: MailTemplateContext | null | undefined,
    existingChannels: MailChannel[]
  ): Promise<void> {
    const channels = variants.map(({ channel }) => channel);

    if (new Set(channels).size !== channels.length) {
      throw new BadRequestException(
        'A template has one version per channel at most.'
      );
    }

    if (
      channels.includes(MailChannel.letter) &&
      !(await this.features.isEnabled('paper-letters'))
    ) {
      throw new ForbiddenException('Letters are not enabled for this medium.');
    }

    for (const variant of variants) {
      if (!variant.sameAsMail) {
        continue;
      }

      if (variant.channel !== MailChannel.letter) {
        throw new BadRequestException(
          'Only a letter version can take its text from the email.'
        );
      }

      if (![...channels, ...existingChannels].includes(MailChannel.mail)) {
        throw new BadRequestException(
          'A letter that takes its text from the email needs an email version.'
        );
      }
    }

    if (
      context &&
      CONTEXTS_WITHOUT_LETTER.includes(context) &&
      [...channels, ...existingChannels].includes(MailChannel.letter)
    ) {
      throw new BadRequestException(
        'A template of this mail type cannot have a letter version.'
      );
    }
  }

  /**
   * Remove what a template says on one channel, unless something still sends
   * it there: flows and system mails always mail, and an event switched to
   * letters prints.
   */
  async deleteMailTemplateVariant(
    templateId: string,
    channel: MailChannel
  ): Promise<void> {
    const template = await this.prisma.mailTemplate.findUnique({
      where: { id: templateId },
      select: {
        variants: { select: { channel: true, sameAsMail: true } },
        _count: {
          select: { subscriptionIntervals: true, userFlowMails: true },
        },
      },
    });

    if (!template) {
      throw new BadRequestException('Mail template not found.');
    }

    if (!template.variants.some(variant => variant.channel === channel)) {
      throw new BadRequestException(
        'This template has no version for that channel.'
      );
    }

    if (template.variants.length === 1) {
      throw new BadRequestException(
        'This is the only version of the template. Delete the template instead.'
      );
    }

    if (channel === MailChannel.mail) {
      if (template.variants.some(variant => variant.sameAsMail)) {
        throw new BadRequestException(
          'The letter version takes its text from the email. Give the letter a text of its own before removing the email version.'
        );
      }

      if (template._count.subscriptionIntervals > 0) {
        throw new BadRequestException(
          'This template is still assigned to a subscription flow, which always sends the email. Please unassign it before removing the email version.'
        );
      }

      if (template._count.userFlowMails > 0) {
        throw new BadRequestException(
          'This template is still assigned to a system mail. Please unassign it before removing the email version.'
        );
      }
    }

    if (
      channel === MailChannel.letter &&
      (await this.prisma.subscriptionInterval.count({
        where: { mailTemplateId: templateId, sendAsLetter: true },
      })) > 0
    ) {
      throw new BadRequestException(
        'A subscription flow still sends this template as a letter. Please switch the letter off there before removing the letter version.'
      );
    }

    await this.prisma.mailTemplateVariant.delete({
      where: { templateId_channel: { templateId, channel } },
    });
  }

  /**
   * Only what every send of a version can carry is let through: Word
   * documents and pdfs, few and small enough for a mail, and none on the
   * email of a template sent as a system mail, which someone waits for (a
   * login link, a password reset). A Word document has to be filled in and
   * converted, which only some renderers do (Gotenberg); a pdf goes as it is.
   * Attachments ship dark with the letters.
   */
  private async assertAttachable(
    variants: MailTemplateVariantInput[],
    template?: {
      id: string;
      versions: {
        channel: MailChannel;
        attachments: { documentId: string }[];
      }[];
    }
  ) {
    for (const variant of variants) {
      const attachmentIds = ownAttachmentIds(variant);

      if (attachmentIds?.length) {
        await this.assertVersionAttachable(
          variant.channel,
          attachmentIds,
          template?.versions
            .find(({ channel }) => channel === variant.channel)
            ?.attachments.map(({ documentId }) => documentId) ?? [],
          template?.id
        );
      }
    }
  }

  private async assertVersionAttachable(
    channel: MailChannel,
    attachmentIds: string[],
    storedIds: string[],
    templateId?: string
  ) {
    if (!(await this.attachments.isAvailable())) {
      throw new ForbiddenException(
        'Attachments are not available for this medium: they need paper letters.'
      );
    }

    if (templateId && channel === MailChannel.mail) {
      const systemMail = await this.prisma.userFlowMail.findFirst({
        where: { mailTemplateId: templateId },
        select: { event: true },
      });

      if (systemMail) {
        throw new BadRequestException(
          `This template is sent as the system mail ${systemMail.event}, which must not wait for attachments. Use another template for mails with attachments.`
        );
      }
    }

    if (
      attachmentIds.length > MAX_TEMPLATE_ATTACHMENTS &&
      attachmentIds.some(id => !storedIds.includes(id))
    ) {
      throw new BadRequestException(
        `A version of a template can carry at most ${MAX_TEMPLATE_ATTACHMENTS} documents.`
      );
    }

    if (new Set(attachmentIds).size !== attachmentIds.length) {
      throw new BadRequestException('A document can be attached only once.');
    }

    const documents = await this.prisma.document.findMany({
      where: { id: { in: attachmentIds } },
      select: {
        id: true,
        title: true,
        filename: true,
        mimeType: true,
        fileSize: true,
      },
    });

    for (const id of attachmentIds) {
      const document = documents.find(candidate => candidate.id === id);

      if (!document) {
        throw new BadRequestException(`Document <${id}> not found.`);
      }

      if (!ATTACHABLE_MIME_TYPES.includes(document.mimeType)) {
        throw new BadRequestException(
          `"${
            document.title || document.filename || id
          }" is neither a Word document (.docx) nor a pdf; only those can be attached.`
        );
      }
    }

    const word = documents.find(({ mimeType }) => mimeType === DOCX_MIME_TYPE);

    if (word && !(await this.attachments.canConvert())) {
      throw new ForbiddenException(
        `"${
          word.title || word.filename || word.id
        }" is a Word document, which this medium cannot attach: that needs a pdf renderer that converts Word documents (Gotenberg). A pdf can be attached as it is.`
      );
    }

    // The pdfs come out about as large as the Word files; the send checks the
    // pdfs themselves.
    if (
      documents.reduce((bytes, { fileSize }) => bytes + fileSize, 0) >
      MAX_ATTACHMENT_BYTES
    ) {
      throw new BadRequestException(
        `The documents are too large together for a mail: at most ${
          MAX_ATTACHMENT_BYTES / 1024 / 1024
        } MB.`
      );
    }
  }

  /**
   * Delete a template, but refuse if it is still wired to a subscription flow,
   * a system mail or a gift code offer, or if it has already sent mails
   * (referenced by logs).
   */
  async deleteMailTemplate(id: string): Promise<void> {
    const template = await this.prisma.mailTemplate.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            subscriptionIntervals: true,
            userFlowMails: true,
            giftCodeOfferPurchaseMails: true,
            giftCodeOfferRedemptionMails: true,
            giftCodeOfferOrderMails: true,
            mailLog: true,
            mailSendJobs: true,
          },
        },
      },
    });

    if (!template) {
      throw new BadRequestException('Mail template not found.');
    }

    if (template._count.subscriptionIntervals > 0) {
      throw new BadRequestException(
        'This template is still assigned to a subscription flow. Please unassign it before deleting.'
      );
    }

    if (template._count.userFlowMails > 0) {
      throw new BadRequestException(
        'This template is still assigned to a system mail. Please unassign it before deleting.'
      );
    }

    if (
      template._count.giftCodeOfferPurchaseMails > 0 ||
      template._count.giftCodeOfferRedemptionMails > 0 ||
      template._count.giftCodeOfferOrderMails > 0
    ) {
      throw new BadRequestException(
        'This template is still assigned to a gift code offer. Please unassign it before deleting.'
      );
    }

    if (template._count.mailLog > 0) {
      throw new BadRequestException(
        `This template has already sent mails, whose log points to it, so it cannot be deleted. ${KEEP_INSTEAD}`
      );
    }

    const sends = template._count.mailSendJobs;

    if (sends > 0) {
      throw new BadRequestException(
        `This template was used by ${sends} manual send${
          sends === 1 ? '' : 's'
        }, whose history points to it, so it cannot be deleted. ${KEEP_INSTEAD}`
      );
    }

    await this.prisma.mailTemplate.delete({ where: { id } });
  }

  /**
   * Pull every template the mail provider hosts into the local store: unknown
   * ones are created, ones already linked by `externalMailTemplateId` get their
   * HTML and subject overwritten. Used to migrate installs from the
   * remote-template model.
   *
   * The local `name` and `context` are only set on creation — a template that
   * was already imported keeps whatever the editor renamed/classified it as.
   */
  async importFromProvider(): Promise<number> {
    const remoteTemplates = await this.mailContext.mailProvider.listTemplates();

    let imported = 0;
    for (const remote of remoteTemplates) {
      // Provider templates (e.g. Mandrill) use `*|NAME|*` merge tags; convert
      // them to our `{{ name }}` syntax so the local engine renders them.
      const htmlContent = convertMandrillPlaceholders(remote.html);
      const subject =
        remote.subject ?
          convertMandrillPlaceholders(remote.subject)
        : undefined;

      const existing = await this.prisma.mailTemplate.findUnique({
        where: { externalMailTemplateId: remote.externalId },
        select: { id: true },
      });

      if (!existing) {
        await this.prisma.mailTemplate.create({
          data: {
            name: remote.name,
            externalMailTemplateId: remote.externalId,
            variants: {
              create: {
                channel: MailChannel.mail,
                htmlContent,
                subject: subject ?? '',
              },
            },
          },
        });
      } else {
        // A provider only knows emails: a letter version written since is
        // not its to overwrite.
        await this.prisma.mailTemplateVariant.upsert({
          where: {
            templateId_channel: {
              templateId: existing.id,
              channel: MailChannel.mail,
            },
          },
          create: {
            templateId: existing.id,
            channel: MailChannel.mail,
            htmlContent,
            subject: subject ?? '',
          },
          // Providers without a remote subject (e.g. Mailgun) must not blank
          // the local one.
          update: { htmlContent, ...(subject ? { subject } : {}) },
        });
      }
      imported++;
    }

    return imported;
  }

  /**
   * Build the `{ user, optional, jwt, currentDate }` data for a context, from a real
   * subscription or sample. The JWT is a sample unless one is handed in: only a
   * test mail carries a real login token, and only for the person triggering it
   * (never the subscription's user).
   */
  private async buildData(
    contextId: MailTemplateContextId,
    subscriptionId: string | null | undefined,
    jwt: string = SAMPLE_JWT
  ) {
    const purl = await this.mailContext.samplePurlData();

    if (!subscriptionId) {
      return { ...assembleSampleMailData(contextId), jwt, ...purl };
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        // The address is only read by a letter preview, which addresses the
        // sheet to this user.
        user: { include: { address: true } },
        memberPlan: true,
        paymentMethod: true,
        deactivation: true,
        periods: true,
      },
    });

    if (!subscription) {
      throw new BadRequestException('Subscription not found.');
    }

    const invoice = await this.prisma.invoice.findFirst({
      where: { subscriptionID: subscriptionId },
      orderBy: { createdAt: 'desc' },
      include: { items: true },
    });

    return assembleMailData(
      contextId,
      {
        user: subscription.user ?? {},
        subscription,
        invoice,
        giftCode: SAMPLE_GIFT_CODES[contextId]?.giftCode,
      },
      jwt,
      purl
    );
  }

  private toContent(input: {
    subject: string;
    html: string;
    text?: string | null;
  }): MailTemplateContent {
    return {
      subject: input.subject,
      htmlContent: input.html,
      textContent: input.text ?? null,
    };
  }

  /** Render a draft template with a context's data (real subscription or sample). */
  async preview(input: {
    contextId: MailTemplateContextId;
    subscriptionId?: string | null;
    subject: string;
    html: string;
    text?: string | null;
    /** Attachments chosen in the editor, possibly not saved yet. */
    attachmentIds?: string[] | null;
  }): Promise<PreviewResult> {
    const data = await this.buildData(input.contextId, input.subscriptionId);
    const composed = composeMail(this.toContent(input), data);
    // Not caught: a document that cannot be rendered fails the send too, so
    // the preview says why before anything goes out.
    const attachments =
      input.attachmentIds?.length ?
        await this.attachments.render(input.attachmentIds, data)
      : [];

    return {
      subject: composed.subject,
      html: composed.messageHtml,
      text: composed.message,
      attachments: attachments.map(({ filename, content }) => ({
        filename,
        pdf: content.toString('base64'),
      })),
    };
  }

  /**
   * Whether letters can be offered at all: a letter provider and a pdf renderer
   * are both set up with their credentials.
   */
  isLetterChannelAvailable(): Promise<boolean> {
    return this.letterContext.isConfigured();
  }

  /**
   * Render a draft template as the letter a send would print, through the same
   * pdf renderer. Addressed to the chosen subscription's user, or to a sample
   * address when previewing with sample data.
   */
  async previewLetter(input: {
    contextId: MailTemplateContextId;
    subscriptionId?: string | null;
    html: string;
    /** Stationery chosen in the editor, possibly not saved yet. */
    letterLayoutId?: string | null;
    /** Documents chosen in the editor, possibly not saved yet. */
    attachmentIds?: string[] | null;
  }): Promise<{ pdf: string }> {
    const data = await this.buildData(input.contextId, input.subscriptionId);

    const pdf = await this.letterContext.renderLetter({
      template: {
        htmlContent: input.html,
        attachmentIds: input.attachmentIds,
      },
      layout: await this.letterContext.resolveLayout(input.letterLayoutId),
      // The window position is chosen per send; a preview shows the default.
      addressPosition: LetterAddressPosition.left,
      data,
      recipient:
        input.subscriptionId ?
          this.letterAddressOf(data.user)
        : SAMPLE_LETTER_ADDRESS,
    });

    return { pdf: pdf.toString('base64') };
  }

  private letterAddressOf(user: any): LetterAddress {
    try {
      return toLetterAddress(user);
    } catch (error) {
      if (error instanceof LetterAddressError) {
        throw new BadRequestException(
          `${user.email ?? user.id} has no usable postal address.`
        );
      }

      throw error;
    }
  }

  /**
   * Compose a draft with a context's data and send it as a test mail. The
   * recipient is always the current editor (enforced by the resolver) and the
   * JWT is generated for that same user.
   */
  async sendTest(input: {
    contextId: MailTemplateContextId;
    subscriptionId?: string | null;
    currentUserId: string;
    recipient: string;
    subject: string;
    html: string;
    text?: string | null;
    /** Attachments chosen in the editor, possibly not saved yet. */
    attachmentIds?: string[] | null;
  }): Promise<void> {
    const data = await this.buildData(
      input.contextId,
      input.subscriptionId,
      await this.mailContext.jwtGenerator(input.currentUserId)
    );

    await this.mailContext.sendComposedContent({
      mailLogID: uuidv7(),
      recipient: input.recipient,
      data,
      attachmentIds: input.attachmentIds ?? [],
      content: this.toContent({
        ...input,
        subject: `[Test] ${input.subject}`,
      }),
    });
  }

  /**
   * Authoritative list of placeholder keys (+ example values) per context,
   * derived from the real flatten/derive pipeline over sample data. This is the
   * single source of truth the editor's curated list is checked against.
   */
  getPlaceholderKeysByContext(): {
    contextId: MailTemplateContextId;
    keys: { key: string; example: string }[];
  }[] {
    return MAIL_TEMPLATE_CONTEXT_IDS.map(contextId => {
      const data = assembleSampleMailData(contextId);
      const flattened = flattenMailData(data);
      const enriched = {
        ...flattened,
        ...deriveDateFormats(flattened),
        ...deriveComputedFields(data),
      };

      return {
        contextId,
        keys: Object.entries(enriched).map(([key, value]) => ({
          key,
          example: String(value),
        })),
      };
    });
  }
}
