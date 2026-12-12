import { PrismaClient } from '@prisma/client';
import { WebsiteFontDocumentResolver } from './website-font-document.resolver';

describe('WebsiteFontDocumentResolver', () => {
  const document = { id: 'doc-1', filename: 'house-sans', extension: '.woff2' };
  const prisma = {
    document: { findUnique: vi.fn(async () => document) },
  };
  const resolver = new WebsiteFontDocumentResolver(
    prisma as unknown as PrismaClient
  );

  beforeEach(() => prisma.document.findUnique.mockClear());

  it('resolves the uploaded file of a custom font', async () => {
    expect(
      await resolver.document({
        name: 'House Sans',
        weight: [],
        style: [],
        documentId: 'doc-1',
      })
    ).toBe(document);
    expect(prisma.document.findUnique).toHaveBeenCalledWith({
      where: { id: 'doc-1' },
    });
  });

  it('has no file for a Google font', async () => {
    expect(
      await resolver.document({ name: 'Roboto', weight: [], style: [] })
    ).toBeNull();
    expect(prisma.document.findUnique).not.toHaveBeenCalled();
  });
});
