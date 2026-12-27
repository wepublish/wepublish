import { PrismaClient } from '@prisma/client';
import { DocumentDataloader } from './document.dataloader';
import { WebsiteFontDocumentResolver } from './website-font-document.resolver';

describe('WebsiteFontDocumentResolver', () => {
  const regular = { id: 'doc-1', filename: 'house-sans', extension: '.woff2' };
  const bold = {
    id: 'doc-2',
    filename: 'house-sans-bold',
    extension: '.woff2',
  };
  const prisma = {
    document: { findMany: vi.fn(async () => [bold, regular]) },
  };
  const font = { name: 'House Sans', weight: [], style: [] };
  let resolver: WebsiteFontDocumentResolver;

  beforeEach(() => {
    prisma.document.findMany.mockClear();
    resolver = new WebsiteFontDocumentResolver(
      new DocumentDataloader(prisma as unknown as PrismaClient)
    );
  });

  it('loads the files of all uploaded fonts in one query', async () => {
    expect(
      await Promise.all([
        resolver.document({ ...font, documentId: 'doc-1' }),
        resolver.document({ ...font, documentId: 'doc-2' }),
        resolver.document({ ...font, documentId: 'doc-3' }),
      ])
    ).toEqual([regular, bold, null]);
    expect(prisma.document.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.document.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['doc-1', 'doc-2', 'doc-3'] } },
    });
  });

  it('has no file for a Google font', async () => {
    expect(await resolver.document(font)).toBeNull();
    expect(prisma.document.findMany).not.toHaveBeenCalled();
  });
});
