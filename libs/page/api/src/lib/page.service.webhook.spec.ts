import type { Mock } from 'vitest';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import {
  PUBLIC_CONTENT_SHARED_NAMESPACES,
  PublicContentCacheInvalidator,
} from '@wepublish/public-content-cache/api';
import { setLogger } from '@wepublish/utils/api';
import { WebhookSender } from '@wepublish/webhook/api';
import pino from 'pino';
import { PageDataloaderService } from './page-dataloader.service';
import { PageService } from './page.service';
import { PageWebhookEvents } from './page-webhook-events';

vi.mock('@wepublish/block-content/api');

const NOW = new Date('2026-12-08T10:00:00.000Z');
const LATER = new Date('2026-12-24T18:00:00.000Z');

const state = {
  pageId: 'page-1',
  url: 'https://example.com/about',
  title: 'About us',
};
const snapshot = { ...state, publishedAt: NOW.toISOString() };

describe('PageService webhooks', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let service: PageService;
  let page: { findUnique: Mock; update: Mock; delete: Mock };
  let facts: { publicState: Mock; snapshot: Mock };
  let dispatch: Mock;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    page = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'page-1',
        slug: 'about',
        publishedAt: null,
        revisions: [{ id: 'revision-2' }],
      }),
      update: vi.fn().mockResolvedValue({ id: 'page-1', revisions: [] }),
      delete: vi.fn().mockResolvedValue({ id: 'page-1' }),
    };
    facts = {
      publicState: vi.fn().mockResolvedValue(null),
      snapshot: vi.fn().mockResolvedValue(snapshot),
    };
    dispatch = vi.fn().mockResolvedValue(undefined);
    const cache = {
      invalidate: vi.fn(),
      invalidateAt: vi.fn(),
      invalidateArticleLayout: vi.fn(),
      invalidateNavigations: vi.fn(),
    };

    const module = await Test.createTestingModule({
      imports: [
        NamespacedCacheTestingModule.forRoot({
          sharedNamespaces: PUBLIC_CONTENT_SHARED_NAMESPACES,
        }),
      ],
      providers: [
        PageService,
        {
          provide: PrismaClient,
          useValue: {
            page,
            pageRevision: { updateMany: vi.fn(), update: vi.fn() },
          },
        },
        { provide: PublicContentCacheInvalidator, useValue: cache },
        { provide: PageDataloaderService, useValue: { prime: vi.fn() } },
        { provide: PageWebhookEvents, useValue: facts },
        { provide: WebhookSender, useValue: { dispatch, prisma: {} } },
      ],
    }).compile();

    service = module.get(PageService);
  });

  afterEach(() => vi.useRealTimers());

  /** Lets what the decorator started and did not wait for finish. */
  const settle = () => new Promise(resolve => setImmediate(resolve));

  describe('publishPage', () => {
    it('sends page.published with what was published, read after the write', async () => {
      await service.publishPage('page-1', NOW);
      await settle();

      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith('page.published', snapshot, {});
      expect(facts.snapshot).toHaveBeenCalledWith('page-1');
      expect(page.update.mock.invocationCallOrder[0]).toBeLessThan(
        facts.snapshot.mock.invocationCallOrder[0]
      );
    });

    // Decided on 2026-12-09: nothing waits for the publication time.
    it('sends a scheduled publication when it is scheduled', async () => {
      const scheduled = { ...snapshot, publishedAt: LATER.toISOString() };
      facts.snapshot.mockResolvedValue(scheduled);

      await service.publishPage('page-1', LATER);
      await settle();

      expect(dispatch).toHaveBeenCalledWith('page.published', scheduled, {});
    });

    // A new version of a page readers can already see is an update,
    // not a publication.
    it.each([
      ['now', NOW],
      ['for a later time', LATER],
    ])(
      'stays silent when a page that is already public is published again %s',
      async (_, publishedAt) => {
        facts.publicState.mockResolvedValue(state);

        await service.publishPage('page-1', publishedAt);
        await settle();

        expect(facts.publicState.mock.invocationCallOrder[0]).toBeLessThan(
          page.update.mock.invocationCallOrder[0]
        );
        expect(facts.snapshot).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
      }
    );

    it('publishes and sends nothing when it cannot tell whether the page was public', async () => {
      facts.publicState.mockRejectedValue(new Error('connection lost'));

      await expect(
        service.publishPage('page-1', NOW)
      ).resolves.toMatchObject({ id: 'page-1' });
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('sends nothing when the publication fails', async () => {
      page.update.mockRejectedValue(new Error('connection lost'));

      await expect(service.publishPage('page-1', NOW)).rejects.toThrow();
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe.each([
    ['unpublishPage', 'unpublished', 'update'],
    ['deletePage', 'deleted', 'delete'],
  ] as const)('%s', (method, reason, write) => {
    it(`sends page.unpublished (${reason}) with what was public before the write`, async () => {
      facts.publicState.mockResolvedValue(state);

      await service[method]('page-1');
      await settle();

      expect(facts.publicState.mock.invocationCallOrder[0]).toBeLessThan(
        page[write].mock.invocationCallOrder[0]
      );
      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith(
        'page.unpublished',
        { ...state, reason, unpublishedAt: NOW.toISOString() },
        {}
      );
    });

    // Also a scheduled page that is withdrawn before its time.
    it('sends nothing for a page that was not public', async () => {
      await service[method]('page-1');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('does its work and sends nothing when the public state cannot be read', async () => {
      facts.publicState.mockRejectedValue(new Error('connection lost'));

      await expect(service[method]('page-1')).resolves.toMatchObject({
        id: 'page-1',
      });
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('sends nothing when the write fails', async () => {
      facts.publicState.mockResolvedValue(state);
      page[write].mockRejectedValue(new Error('connection lost'));

      await expect(service[method]('page-1')).rejects.toThrow();
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });
});
