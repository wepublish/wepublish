import {
  MailChannel,
  MailTemplateVariant,
  Prisma,
  PrismaClient,
} from '@prisma/client';

/** A file sent along with a mail. */
export interface MailAttachment {
  filename: string;
  contentType: string;
  content: Buffer;
}

/**
 * Injection token for whoever turns the documents attached to a template into
 * files. The mail lib only knows the token; the letter lib, which owns the pdf
 * renderer, provides it. Optional, so an installation without one keeps
 * mailing templates that carry no attachments.
 */
export const MAIL_ATTACHMENT_RENDERER = 'MAIL_ATTACHMENT_RENDERER';

export interface MailAttachmentRenderer {
  /**
   * The documents as pdfs, in the order given: a Word document filled in with
   * the mail data like the template itself and converted, a pdf as it is. `data` is the raw mail data, as
   * `composeMail` takes it. Throws if any of them cannot be rendered: a mail
   * must not go out without the documents it promises.
   */
  render(
    documentIds: string[],
    data: Record<string, unknown>
  ): Promise<MailAttachment[]>;
  placeholders(documentIds: string[]): Promise<string[]>;
}

/** Load a version's documents with it, in their order. */
export const VERSION_ATTACHMENT_IDS = {
  attachments: {
    select: { documentId: true },
    orderBy: { position: 'asc' },
  },
} as const satisfies Prisma.MailTemplateVariantInclude;

/** What of a version decides which documents a send on its channel carries. */
export type VersionAttachments = Pick<
  MailTemplateVariant,
  'channel' | 'sameAsMail' | 'ownAttachments'
> & { attachments: { documentId: string }[] };

/**
 * The documents a send of the template on a channel carries, in their order.
 * They belong to the version: an email attaches its own, a letter prints its
 * own after its pages. Only a letter that says what the email says also
 * takes the email's documents, until it is given its own.
 */
export function attachmentIdsFor(
  versions: VersionAttachments[],
  channel: MailChannel
): string[] {
  const version = versions.find(candidate => candidate.channel === channel);

  if (!version) {
    return [];
  }

  const followsMail =
    channel === MailChannel.letter &&
    version.sameAsMail &&
    !version.ownAttachments;

  return followsMail ?
      attachmentIdsFor(versions, MailChannel.mail)
    : attachmentIdsOf(version);
}

/** {@link attachmentIdsFor} for a template still in the database. */
export async function loadAttachmentIds(
  prisma: Pick<PrismaClient, 'mailTemplateVariant'>,
  mailTemplateId: string,
  channel: MailChannel
): Promise<string[]> {
  return attachmentIdsFor(
    await prisma.mailTemplateVariant.findMany({
      where: { templateId: mailTemplateId },
      select: {
        channel: true,
        sameAsMail: true,
        ownAttachments: true,
        ...VERSION_ATTACHMENT_IDS,
      },
    }),
    channel
  );
}

/** The ids of a version's own documents, loaded with it. */
export function attachmentIdsOf(version: {
  attachments?: { documentId: string }[];
}): string[] {
  return version.attachments?.map(({ documentId }) => documentId) ?? [];
}

export async function loadAttachmentPlaceholders(
  renderer: Pick<MailAttachmentRenderer, 'placeholders'> | undefined,
  documentIds: string[] = []
): Promise<string[]> {
  if (!renderer || !documentIds.length) {
    return [];
  }

  try {
    return await renderer.placeholders(documentIds);
  } catch (error) {
    if (error instanceof MailAttachmentError) {
      throw error;
    }

    throw new MailAttachmentError(
      `The attachments could not be read: ${(error as Error).message}`,
      error
    );
  }
}

/**
 * The documents attached to a mail could not be rendered, so the mail was not
 * sent. It concerns the mails of one template only: a batch records it and
 * goes on with the next recipient.
 */
export class MailAttachmentError extends Error {
  constructor(
    message: string,
    override readonly cause?: unknown
  ) {
    super(message);
    this.name = 'MailAttachmentError';
  }
}
