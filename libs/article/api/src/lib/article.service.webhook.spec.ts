import type { Mock } from 'vitest';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import {
  PUBLIC_CONTENT_SHARED_NAMESPACES,
  PublicContentCacheInvalidator,
} from '@wepublish/public-content-cache/api';
import { TrackingPixelService } from '@wepublish/tracking-pixel/api';
import { setLogger } from '@wepublish/utils/api';
import { WebhookSender } from '@wepublish/webhook/api';
import pino from 'pino';
import { ArticleDataloaderService } from './article-dataloader.service';
import { ArticlePublicationWatcher } from './article-publication.watcher';
import { ArticleService } from './article.service';
import { ArticleWebhookEvents } from './article-webhook-events';

vi.mock('@wepublish/block-content/api');

const NOW = new Date('2026-12-08T10:00:00.000Z');
const LATER = new Date('2026-12-24T18:00:00.000Z');

const state = {
  articleId: 'article-1',
  url: 'https://example.com/a/the-first-snow',
  title: 'The first snow',
};
const snapshot = { ...state, publishedAt: NOW.toISOString() };

describe('ArticleService webhooks', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let service: ArticleService;
  let article: { findUnique: Mock; update: Mock; delete: Mock };
  let facts: { publicState: Mock; snapshot: Mock };
  let dispatch: Mock;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    article = {
      findUnique: vi.fn().mockResolvedValue({
        id: 'article-1',
        slug: 'the-first-snow',
        publishedAt: null,
        revisions: [{ id: 'revision-2' }],
      }),
      update: vi.fn().mockResolvedValue({ id: 'article-1', revisions: [] }),
      delete: vi.fn().mockResolvedValue({ id: 'article-1' }),
    };
    facts = {
      publicState: vi.fn().mockResolvedValue(null),
      snapshot: vi.fn().mockResolvedValue(snapshot),
    };
    dispatch = vi.fn().mockResolvedValue(undefined);
    const cache = {
      invalidate: vi.fn(),
      invalidateArticlePages: vi.fn(),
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
        ArticleService,
        {
          provide: PrismaClient,
          useValue: {
            article,
            articleRevision: { updateMany: vi.fn(), update: vi.fn() },
          },
        },
        { provide: TrackingPixelService, useValue: {} },
        { provide: PublicContentCacheInvalidator, useValue: cache },
        { provide: ArticlePublicationWatcher, useValue: { schedule: vi.fn() } },
        { provide: ArticleDataloaderService, useValue: { prime: vi.fn() } },
        { provide: ArticleWebhookEvents, useValue: facts },
        { provide: WebhookSender, useValue: { dispatch, prisma: {} } },
      ],
    }).compile();

    service = module.get(ArticleService);
  });

  afterEach(() => vi.useRealTimers());

  /** Lets what the decorator started and did not wait for finish. */
  const settle = () => new Promise(resolve => setImmediate(resolve));

  describe('publishArticle', () => {
    it('sends article.published with what was published, read after the write', async () => {
      await service.publishArticle('article-1', NOW);
      await settle();

      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith('article.published', snapshot, {});
      expect(facts.snapshot).toHaveBeenCalledWith('article-1');
      expect(article.update.mock.invocationCallOrder[0]).toBeLessThan(
        facts.snapshot.mock.invocationCallOrder[0]
      );
    });

    // Decided on 2026-12-09: nothing waits for the publication time.
    it('sends a scheduled publication when it is scheduled', async () => {
      const scheduled = { ...snapshot, publishedAt: LATER.toISOString() };
      facts.snapshot.mockResolvedValue(scheduled);

      await service.publishArticle('article-1', LATER);
      await settle();

      expect(dispatch).toHaveBeenCalledWith('article.published', scheduled, {});
    });

    // A new version of an article readers can already see is an update,
    // not a publication.
    it.each([
      ['now', NOW],
      ['for a later time', LATER],
    ])(
      'stays silent when an article that is already public is published again %s',
      async (_, publishedAt) => {
        facts.publicState.mockResolvedValue(state);

        await service.publishArticle('article-1', publishedAt);
        await settle();

        expect(facts.publicState.mock.invocationCallOrder[0]).toBeLessThan(
          article.update.mock.invocationCallOrder[0]
        );
        expect(facts.snapshot).not.toHaveBeenCalled();
        expect(dispatch).not.toHaveBeenCalled();
      }
    );

    it('publishes and sends nothing when it cannot tell whether the article was public', async () => {
      facts.publicState.mockRejectedValue(new Error('connection lost'));

      await expect(
        service.publishArticle('article-1', NOW)
      ).resolves.toMatchObject({ id: 'article-1' });
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('sends nothing when the publication fails', async () => {
      article.update.mockRejectedValue(new Error('connection lost'));

      await expect(service.publishArticle('article-1', NOW)).rejects.toThrow();
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });

  describe.each([
    ['unpublishArticle', 'unpublished', 'update'],
    ['deleteArticle', 'deleted', 'delete'],
  ] as const)('%s', (method, reason, write) => {
    it(`sends article.unpublished (${reason}) with what was public before the write`, async () => {
      facts.publicState.mockResolvedValue(state);

      await service[method]('article-1');
      await settle();

      expect(facts.publicState.mock.invocationCallOrder[0]).toBeLessThan(
        article[write].mock.invocationCallOrder[0]
      );
      expect(dispatch).toHaveBeenCalledTimes(1);
      expect(dispatch).toHaveBeenCalledWith(
        'article.unpublished',
        { ...state, reason, unpublishedAt: NOW.toISOString() },
        {}
      );
    });

    // Also a scheduled article that is withdrawn before its time.
    it('sends nothing for an article that was not public', async () => {
      await service[method]('article-1');
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('does its work and sends nothing when the public state cannot be read', async () => {
      facts.publicState.mockRejectedValue(new Error('connection lost'));

      await expect(service[method]('article-1')).resolves.toMatchObject({
        id: 'article-1',
      });
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });

    it('sends nothing when the write fails', async () => {
      facts.publicState.mockResolvedValue(state);
      article[write].mockRejectedValue(new Error('connection lost'));

      await expect(service[method]('article-1')).rejects.toThrow();
      await settle();

      expect(dispatch).not.toHaveBeenCalled();
    });
  });
});
