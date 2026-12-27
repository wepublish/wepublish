import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { MediaAdapter } from '@wepublish/image/api';
import { DocumentUploadService } from './document-upload.service';

describe('DocumentUploadService.deleteDocument', () => {
  function setup(attachedTo: string[] = [], fonts: unknown = []) {
    const prisma = {
      websiteSettings: {
        findFirst: vi.fn(async (): Promise<{ fonts: unknown } | null> => ({
          fonts,
        })),
      },
      mailTemplateAttachment: {
        findMany: vi.fn(async () =>
          attachedTo.map(name => ({ variant: { template: { name } } }))
        ),
      },
      document: { delete: vi.fn(async () => undefined) },
    };
    const mediaAdapter = { deleteDocument: vi.fn(async () => true) };

    const service = new DocumentUploadService(
      prisma as unknown as PrismaClient,
      mediaAdapter as unknown as MediaAdapter
    );

    return { service, prisma, mediaAdapter };
  }

  it('deletes a document no mail template attaches', async () => {
    const { service, prisma, mediaAdapter } = setup();

    expect(await service.deleteDocument('doc-1')).toBe('doc-1');
    expect(mediaAdapter.deleteDocument).toHaveBeenCalledWith('doc-1');
    expect(prisma.document.delete).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
    });
  });

  // The file would be gone from the media server before the database refused,
  // and every mail of the template would fail from then on.
  it('keeps a document a mail template attaches, naming the templates', async () => {
    // The email and the letter of «Rechnung» both carry it.
    const { service, prisma, mediaAdapter } = setup([
      'Rechnung',
      'Rechnung',
      'Vertrag',
    ]);

    const error = await service.deleteDocument('doc-1').catch(e => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toContain('the mail templates Rechnung, Vertrag.');
    expect(mediaAdapter.deleteDocument).not.toHaveBeenCalled();
    expect(prisma.document.delete).not.toHaveBeenCalled();
    expect(prisma.mailTemplateAttachment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { documentId: 'doc-1' } })
    );
  });

  it('keeps a document a website font is loaded from, naming the font', async () => {
    const { service, prisma, mediaAdapter } = setup(
      [],
      [
        { name: 'Roboto', weight: [], style: [] },
        { name: 'House Sans', weight: [], style: [], documentId: 'doc-1' },
      ]
    );

    const error = await service.deleteDocument('doc-1').catch(e => e);

    expect(error).toBeInstanceOf(BadRequestException);
    expect(error.message).toContain('the website font House Sans.');
    expect(mediaAdapter.deleteDocument).not.toHaveBeenCalled();
    expect(prisma.document.delete).not.toHaveBeenCalled();
  });

  it('deletes a document when no website settings exist yet', async () => {
    const { service, prisma } = setup();
    prisma.websiteSettings.findFirst.mockResolvedValueOnce(null);

    expect(await service.deleteDocument('doc-1')).toBe('doc-1');
  });
});
