import { MailChannel } from '@prisma/client';
import {
  attachmentIdsFor,
  loadAttachmentIds,
  VersionAttachments,
} from './mail-attachment';

const version = (
  channel: MailChannel,
  documentIds: string[],
  flags: Partial<Pick<VersionAttachments, 'sameAsMail' | 'ownAttachments'>> = {}
): VersionAttachments => ({
  channel,
  sameAsMail: false,
  ownAttachments: false,
  attachments: documentIds.map(documentId => ({ documentId })),
  ...flags,
});

describe('attachmentIdsFor', () => {
  it("gives the email what the email's version lists, in its order", () => {
    expect(
      attachmentIdsFor(
        [
          version(MailChannel.mail, ['doc-2', 'doc-1']),
          version(MailChannel.letter, ['doc-3']),
        ],
        MailChannel.mail
      )
    ).toEqual(['doc-2', 'doc-1']);
  });

  it('gives a letter with its own text its own documents', () => {
    expect(
      attachmentIdsFor(
        [
          version(MailChannel.mail, ['doc-1']),
          version(MailChannel.letter, ['doc-3']),
        ],
        MailChannel.letter
      )
    ).toEqual(['doc-3']);
  });

  it('prints none for a letter with its own text and no documents, whatever the email attaches', () => {
    expect(
      attachmentIdsFor(
        [version(MailChannel.mail, ['doc-1']), version(MailChannel.letter, [])],
        MailChannel.letter
      )
    ).toEqual([]);
  });

  it('prints what the email attaches after a letter that says what the email says', () => {
    expect(
      attachmentIdsFor(
        [
          version(MailChannel.mail, ['doc-1', 'doc-2']),
          version(MailChannel.letter, ['left-over'], { sameAsMail: true }),
        ],
        MailChannel.letter
      )
    ).toEqual(['doc-1', 'doc-2']);
  });

  it('keeps the own documents of a letter that says what the email says but was given its own', () => {
    expect(
      attachmentIdsFor(
        [
          version(MailChannel.mail, ['doc-1']),
          version(MailChannel.letter, ['slip'], {
            sameAsMail: true,
            ownAttachments: true,
          }),
        ],
        MailChannel.letter
      )
    ).toEqual(['slip']);
  });

  it('lets such a letter print none while the email still attaches', () => {
    expect(
      attachmentIdsFor(
        [
          version(MailChannel.mail, ['doc-1']),
          version(MailChannel.letter, [], {
            sameAsMail: true,
            ownAttachments: true,
          }),
        ],
        MailChannel.letter
      )
    ).toEqual([]);
  });

  it('has none for a channel the template is not written for', () => {
    expect(
      attachmentIdsFor(
        [version(MailChannel.letter, ['doc-3'])],
        MailChannel.mail
      )
    ).toEqual([]);
  });
});

describe('loadAttachmentIds', () => {
  it('reads the versions of the template with their documents in order', async () => {
    const findMany = vi.fn(async () => [
      version(MailChannel.mail, ['doc-2', 'doc-1']),
    ]);
    const prisma = { mailTemplateVariant: { findMany } } as any;

    await expect(
      loadAttachmentIds(prisma, 'template-1', MailChannel.mail)
    ).resolves.toEqual(['doc-2', 'doc-1']);
    expect(findMany).toHaveBeenCalledWith({
      where: { templateId: 'template-1' },
      select: {
        channel: true,
        sameAsMail: true,
        ownAttachments: true,
        attachments: {
          select: { documentId: true },
          orderBy: { position: 'asc' },
        },
      },
    });
  });

  it('has none for a template that does not exist', async () => {
    const prisma = {
      mailTemplateVariant: { findMany: vi.fn(async () => []) },
    } as any;

    await expect(
      loadAttachmentIds(prisma, 'gone', MailChannel.letter)
    ).resolves.toEqual([]);
  });
});
