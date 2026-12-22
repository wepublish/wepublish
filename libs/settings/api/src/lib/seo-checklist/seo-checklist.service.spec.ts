import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { URLAdapter } from '@wepublish/nest-modules';
import { seoChecklistItemError } from '@wepublish/utils';
import { SeoChecklistService } from './seo-checklist.service';
import { SeoCheckId, SeoCheckStatus } from './seo-checklist.model';
import { Mock } from 'vitest';
import { gzipSync } from 'node:zlib';

const mockPrisma = {
  article: { findFirst: vi.fn() },
  peerProfile: { findFirst: vi.fn() },
  seoChecklistItem: {
    findMany: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
};

const responses: Record<string, { status: number; body: string }> = {
  'https://example.com/api/sitemap': {
    status: 200,
    body: '<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"><url></url></urlset>',
  },
  'https://example.com/api/rss-feed': {
    status: 200,
    body: '<rss version="2.0"></rss>',
  },
  'https://example.com/a/foo': {
    status: 200,
    body: '<link rel="canonical" href="https://example.com/a/foo"><script type="application/ld+json">{"@type":"NewsArticle"}</script>',
  },
};

describe('SeoChecklistService', () => {
  let service: SeoChecklistService;
  let fetchSpy: Mock;

  beforeEach(async () => {
    vi.clearAllMocks();

    mockPrisma.seoChecklistItem.findMany.mockResolvedValue([]);

    fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockImplementation(async (input: string | URL | Request) => {
        const response = responses[input.toString()];

        if (!response) {
          return new Response('', { status: 404 });
        }

        return new Response(response.body, { status: response.status });
      });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SeoChecklistService,
        { provide: PrismaClient, useValue: mockPrisma },
        {
          provide: URLAdapter,
          useValue: new URLAdapter('https://example.com'),
        },
      ],
    }).compile();

    service = module.get(SeoChecklistService);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  test('probes the existing sitemap, feed and latest article', async () => {
    mockPrisma.article.findFirst.mockResolvedValue({ id: '1', slug: 'foo' });
    mockPrisma.peerProfile.findFirst.mockResolvedValue({
      name: 'Example',
      logoID: 'logo',
    });

    const checklist = await service.getChecklist();

    expect(fetchSpy.mock.calls.map(([url]) => url).sort()).toEqual([
      'https://example.com/a/foo',
      'https://example.com/api/rss-feed',
      'https://example.com/api/sitemap',
    ]);
    expect(mockPrisma.article.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hidden: false, peerId: null }),
      })
    );
    expect(
      checklist.checks.every(check => check.status === SeoCheckStatus.Ok)
    ).toBe(true);
    expect(checklist).toMatchObject({
      websiteUrl: 'https://example.com',
      sitemapUrl: 'https://example.com/api/sitemap',
      rssFeedUrl: 'https://example.com/api/rss-feed',
    });
  });

  test('probes the nested sitemaps of a sitemap index', async () => {
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.peerProfile.findFirst.mockResolvedValue(null);

    const indexResponses: Record<string, string> = {
      'https://example.com/api/sitemap': `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<sitemap><loc>https://example.com/api/sitemap/news</loc></sitemap>
<sitemap><loc>https://example.com/api/sitemap/pages</loc></sitemap>
</sitemapindex>`,
      'https://example.com/api/sitemap/news':
        '<urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"><url></url></urlset>',
      'https://example.com/api/sitemap/pages':
        '<urlset><url></url><url></url></urlset>',
    };

    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const body = indexResponses[input.toString()];

      return body ?
          new Response(body, { status: 200 })
        : new Response('', { status: 404 });
    });

    const checklist = await service.getChecklist();

    expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual(
      expect.arrayContaining([
        'https://example.com/api/sitemap/news',
        'https://example.com/api/sitemap/pages',
      ])
    );
    expect(
      checklist.checks.find(check => check.id === SeoCheckId.Sitemap)
    ).toMatchObject({ status: SeoCheckStatus.Ok, detail: '3' });
    expect(
      checklist.checks.find(check => check.id === SeoCheckId.NewsSitemap)
        ?.status
    ).toBe(SeoCheckStatus.Ok);
  });

  test('only probes nested sitemaps on the origin of the sitemap', async () => {
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.peerProfile.findFirst.mockResolvedValue(null);

    const indexResponses: Record<string, string> = {
      'https://example.com/api/sitemap': `<sitemapindex>
<sitemap><loc>http://169.254.169.254/latest/meta-data</loc></sitemap>
<sitemap><loc>/api/sitemap/pages</loc></sitemap>
<sitemap><loc>HTTPS://EXAMPLE.COM/api/sitemap/pages</loc></sitemap>
<sitemap><loc>https://other.example/sitemap.xml</loc></sitemap>
</sitemapindex>`,
      'https://example.com/api/sitemap/pages':
        '<urlset><url></url><url></url></urlset>',
    };

    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const body = indexResponses[input.toString()];

      return body ?
          new Response(body, { status: 200 })
        : new Response('', { status: 404 });
    });

    const checklist = await service.getChecklist();

    expect(fetchSpy.mock.calls.map(([url]) => url).sort()).toEqual([
      'https://example.com/api/rss-feed',
      'https://example.com/api/sitemap',
      'https://example.com/api/sitemap/pages',
    ]);
    expect(
      checklist.checks.find(check => check.id === SeoCheckId.Sitemap)
    ).toMatchObject({
      status: SeoCheckStatus.Error,
      detail:
        'http://169.254.169.254/latest/meta-data: Not on https://example.com (+1 more)',
    });
  });

  test('probes at most four nested sitemaps at once', async () => {
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.peerProfile.findFirst.mockResolvedValue(null);

    const chunks = Array.from(
      { length: 10 },
      (_, index) => `https://example.com/api/sitemap/articles-${2010 + index}`
    );
    let running = 0;
    let maxRunning = 0;

    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      const url = input.toString();

      if (url === 'https://example.com/api/sitemap') {
        return new Response(
          `<sitemapindex>${chunks.map(chunk => `<sitemap><loc>${chunk}</loc></sitemap>`).join('')}</sitemapindex>`
        );
      }

      if (!chunks.includes(url)) {
        return new Response('', { status: 404 });
      }

      maxRunning = Math.max(maxRunning, ++running);
      await new Promise(resolve => setTimeout(resolve, 5));
      running--;

      return new Response('<urlset><url></url></urlset>');
    });

    const checklist = await service.getChecklist();

    expect(maxRunning).toBe(4);
    expect(
      checklist.checks.find(check => check.id === SeoCheckId.Sitemap)
    ).toMatchObject({ status: SeoCheckStatus.Ok, detail: '10' });
  });

  test('decompresses gzipped sitemaps', async () => {
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.peerProfile.findFirst.mockResolvedValue(null);

    fetchSpy.mockImplementation(async (input: string | URL | Request) => {
      switch (input.toString()) {
        case 'https://example.com/api/sitemap':
          return new Response(
            '<sitemapindex><sitemap><loc>https://example.com/sitemap-1.xml.gz</loc></sitemap></sitemapindex>'
          );
        case 'https://example.com/sitemap-1.xml.gz':
          return new Response(
            gzipSync('<urlset><url></url><url></url></urlset>'),
            { headers: { 'content-type': 'application/gzip' } }
          );
        default:
          return new Response('', { status: 404 });
      }
    });

    const checklist = await service.getChecklist();

    expect(
      checklist.checks.find(check => check.id === SeoCheckId.Sitemap)
    ).toMatchObject({ status: SeoCheckStatus.Ok, detail: '2' });
  });

  test('does not probe an article when none is published', async () => {
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.peerProfile.findFirst.mockResolvedValue(null);

    const checklist = await service.getChecklist();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(
      checklist.checks.find(check => check.id === SeoCheckId.ArticleMarkup)
        ?.status
    ).toBe(SeoCheckStatus.Info);
  });

  test('reports network failures instead of throwing', async () => {
    mockPrisma.article.findFirst.mockResolvedValue(null);
    mockPrisma.peerProfile.findFirst.mockResolvedValue(null);
    fetchSpy.mockRejectedValue(new Error('fetch failed'));

    const checklist = await service.getChecklist();

    expect(
      checklist.checks.find(check => check.id === SeoCheckId.Sitemap)
    ).toMatchObject({ status: SeoCheckStatus.Error, detail: 'fetch failed' });
    expect(
      checklist.checks.find(check => check.id === SeoCheckId.Feed)?.status
    ).toBe(SeoCheckStatus.Warning);
  });

  test('returns completed items with the name of who completed them', async () => {
    const modifiedAt = new Date('2026-09-28T10:00:00Z');

    mockPrisma.seoChecklistItem.findMany.mockResolvedValue([
      {
        itemId: 'gsc-verify',
        modifiedAt,
        completedBy: { firstName: 'Ada', name: 'Lovelace' },
      },
      { itemId: 'gsc-sitemap', modifiedAt, completedBy: null },
    ]);

    await expect(service.getCompletedItems()).resolves.toEqual([
      {
        itemId: 'gsc-verify',
        completedAt: modifiedAt,
        completedBy: 'Ada Lovelace',
      },
      {
        itemId: 'gsc-sitemap',
        completedAt: modifiedAt,
        completedBy: undefined,
      },
    ]);
  });

  test('marks an item as completed by the current user', async () => {
    await service.updateItem('gsc-verify', true, 'user-1');

    expect(mockPrisma.seoChecklistItem.upsert).toHaveBeenCalledWith({
      where: { itemId: 'gsc-verify' },
      create: { itemId: 'gsc-verify', completedByUserId: 'user-1' },
      update: { completedByUserId: 'user-1' },
    });
    expect(mockPrisma.seoChecklistItem.findMany).toHaveBeenCalled();
  });

  test('removes an item when it is unchecked', async () => {
    await service.updateItem('gsc-verify', false, 'user-1');

    expect(mockPrisma.seoChecklistItem.deleteMany).toHaveBeenCalledWith({
      where: { itemId: 'gsc-verify' },
    });
    expect(mockPrisma.seoChecklistItem.upsert).not.toHaveBeenCalled();
  });

  test.each(['unknown-item', 'sitemap'])('refuses to tick %s', async itemId => {
    const message = seoChecklistItemError(itemId);

    expect(message).toEqual(expect.stringContaining(`"${itemId}"`));

    const result = service.updateItem(itemId, true, 'user-1');

    await expect(result).rejects.toBeInstanceOf(BadRequestException);
    await expect(result).rejects.toThrow(message);
    expect(mockPrisma.seoChecklistItem.upsert).not.toHaveBeenCalled();
  });

  test('unticks an id that is no longer on the list', async () => {
    await service.updateItem('removed-item', false, 'user-1');

    expect(mockPrisma.seoChecklistItem.deleteMany).toHaveBeenCalledWith({
      where: { itemId: 'removed-item' },
    });
  });

  test('rejects invalid item ids', async () => {
    await expect(
      service.updateItem('<script>', true, 'user-1')
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(mockPrisma.seoChecklistItem.upsert).not.toHaveBeenCalled();
  });
});
