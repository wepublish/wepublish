import type { Mock } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { MediaAdapter } from '@wepublish/image/api';
import { URLAdapter } from '@wepublish/nest-modules';
import { parseWebhookEventData } from '@wepublish/webhook/api';
import { ArticleWebhookEvents } from './article-webhook-events';

const NOW = new Date('2026-12-08T10:00:00.000Z');

const publicArticle = () => ({
  id: 'article-1',
  slug: 'the-first-snow',
  publishedAt: new Date('2026-12-08T06:00:00.000Z'),
  tags: [
    { tag: { id: 'tag-1', tag: 'Winter' } },
    { tag: { id: 'tag-2', tag: null } },
  ],
  ArticleRevisionPublished: {
    articleRevision: {
      id: 'revision-1',
      title: ' The first snow ',
      preTitle: 'Weather',
      lead: '',
      hideAuthor: false,
      publishedAt: new Date('2026-12-08T06:00:00.000Z'),
      image: { id: 'image-1' },
      authors: [
        { author: { id: 'author-1', name: 'Ada Lovelace', slug: 'ada' } },
      ],
    },
  },
});

describe('ArticleWebhookEvents', () => {
  let findUnique: Mock;
  let events: ArticleWebhookEvents;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    findUnique = vi.fn().mockResolvedValue(publicArticle());
    events = new ArticleWebhookEvents(
      { article: { findUnique } } as unknown as PrismaClient,
      {
        getArticleUrl: async (article: { slug: string }) =>
          `https://example.com/a/${article.slug}`,
      } as unknown as URLAdapter,
      {
        getImageURL: async (image: { id: string }) =>
          `https://media.example.com/${image.id}`,
      } as unknown as MediaAdapter
    );
  });

  afterEach(() => vi.useRealTimers());

  describe('publicState', () => {
    it('describes an article that is public right now', async () => {
      await expect(events.publicState('article-1')).resolves.toEqual({
        articleId: 'article-1',
        url: 'https://example.com/a/the-first-snow',
        title: 'The first snow',
      });
    });

    it.each([
      ['does not exist', null],
      ['was never published', { ...publicArticle(), publishedAt: null }],
      [
        'is scheduled for later',
        { ...publicArticle(), publishedAt: new Date('2026-12-24T18:00:00Z') },
      ],
      [
        'has no published revision',
        { ...publicArticle(), ArticleRevisionPublished: null },
      ],
    ])('is null when the article %s', async (_, article) => {
      findUnique.mockResolvedValue(article);

      await expect(events.publicState('article-1')).resolves.toBeNull();
    });

    // The decorator that calls this catches the error and sends nothing;
    // "not public" would make a failed read look like a first publication.
    it('fails when the article cannot be read, instead of calling it not public', async () => {
      findUnique.mockRejectedValue(new Error('connection lost'));

      await expect(events.publicState('article-1')).rejects.toThrow(
        'connection lost'
      );
    });
  });

  describe('snapshot', () => {
    /** The article as `snapshot` reads it: the newest published revision. */
    const published = (
      change: (revision: ReturnType<typeof revisionOf>) => void = () => undefined
    ) => {
      const { ArticleRevisionPublished, ...article } = publicArticle();
      const revision = ArticleRevisionPublished.articleRevision;

      change(revision);

      return { ...article, revisions: [revision] };
    };
    const revisionOf = () =>
      publicArticle().ArticleRevisionPublished.articleRevision;

    beforeEach(() => findUnique.mockResolvedValue(published()));

    it('describes the publication in the catalogue shape', async () => {
      const snapshot = await events.snapshot('article-1');

      expect(snapshot).toEqual({
        articleId: 'article-1',
        url: 'https://example.com/a/the-first-snow',
        title: 'The first snow',
        preTitle: 'Weather',
        lead: null,
        authors: [{ id: 'author-1', name: 'Ada Lovelace' }],
        tags: [{ id: 'tag-1', tag: 'Winter' }],
        imageUrl: 'https://media.example.com/image-1',
        publishedAt: '2026-12-08T06:00:00.000Z',
      });
      expect(parseWebhookEventData('article.published', snapshot)).toEqual(
        snapshot
      );
    });

    it('reads the newest revision that has a publication time', async () => {
      await events.snapshot('article-1');

      expect(findUnique.mock.calls[0][0].include.revisions).toMatchObject({
        where: { publishedAt: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 1,
      });
    });

    // A scheduled publication is announced when it is scheduled.
    it('describes a publication that is scheduled for later, with its time', async () => {
      const later = new Date('2026-12-24T18:00:00.000Z');

      findUnique.mockResolvedValue({
        ...published(revision => {
          revision.publishedAt = later;
        }),
        publishedAt: later,
      });

      await expect(events.snapshot('article-1')).resolves.toMatchObject({
        title: 'The first snow',
        publishedAt: later.toISOString(),
      });
    });

    it('leaves the authors out when the article hides them', async () => {
      findUnique.mockResolvedValue(
        published(revision => {
          revision.hideAuthor = true;
        })
      );

      await expect(events.snapshot('article-1')).resolves.toMatchObject({
        authors: [],
      });
    });

    it('has no image URL for an article without an image', async () => {
      findUnique.mockResolvedValue(
        published(revision => {
          revision.image = null as never;
        })
      );

      await expect(events.snapshot('article-1')).resolves.toMatchObject({
        imageUrl: null,
      });
    });

    it.each([
      ['does not exist', null],
      ['has no published revision', { ...published(), revisions: [] }],
    ])('is null when the article %s', async (_, article) => {
      findUnique.mockResolvedValue(article);

      await expect(events.snapshot('article-1')).resolves.toBeNull();
    });
  });
});
