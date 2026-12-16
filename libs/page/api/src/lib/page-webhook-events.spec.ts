import type { Mock } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { MediaAdapter } from '@wepublish/image/api';
import { URLAdapter } from '@wepublish/nest-modules';
import { parseWebhookEventData } from '@wepublish/webhook/api';
import { PageWebhookEvents } from './page-webhook-events';

const NOW = new Date('2026-12-08T10:00:00.000Z');

const publicPage = () => ({
  id: 'page-1',
  slug: 'about',
  publishedAt: new Date('2026-12-08T06:00:00.000Z'),
  tags: [
    { tag: { id: 'tag-1', tag: 'Winter' } },
    { tag: { id: 'tag-2', tag: null } },
  ],
  PagesRevisionPublished: {
    pageRevision: {
      id: 'revision-1',
      title: ' About us ',
      description: ' Who we are. ',
      publishedAt: new Date('2026-12-08T06:00:00.000Z'),
      image: { id: 'image-1' },
    },
  },
});

describe('PageWebhookEvents', () => {
  let findUnique: Mock;
  let events: PageWebhookEvents;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    findUnique = vi.fn().mockResolvedValue(publicPage());
    events = new PageWebhookEvents(
      { page: { findUnique } } as unknown as PrismaClient,
      {
        getPageUrl: async (page: { slug: string }) =>
          `https://example.com/${page.slug}`,
      } as unknown as URLAdapter,
      {
        getImageURL: async (image: { id: string }) =>
          `https://media.example.com/${image.id}`,
      } as unknown as MediaAdapter
    );
  });

  afterEach(() => vi.useRealTimers());

  describe('publicState', () => {
    it('describes a page that is public right now', async () => {
      await expect(events.publicState('page-1')).resolves.toEqual({
        pageId: 'page-1',
        url: 'https://example.com/about',
        title: 'About us',
      });
    });

    it.each([
      ['does not exist', null],
      ['was never published', { ...publicPage(), publishedAt: null }],
      [
        'is scheduled for later',
        { ...publicPage(), publishedAt: new Date('2026-12-24T18:00:00Z') },
      ],
      [
        'has no published revision',
        { ...publicPage(), PagesRevisionPublished: null },
      ],
    ])('is null when the page %s', async (_, page) => {
      findUnique.mockResolvedValue(page);

      await expect(events.publicState('page-1')).resolves.toBeNull();
    });

    // The decorator that calls this catches the error and sends nothing;
    // "not public" would make a failed read look like a first publication.
    it('fails when the page cannot be read, instead of calling it not public', async () => {
      findUnique.mockRejectedValue(new Error('connection lost'));

      await expect(events.publicState('page-1')).rejects.toThrow(
        'connection lost'
      );
    });
  });

  describe('snapshot', () => {
    /** The page as `snapshot` reads it: the newest published revision. */
    const published = (
      change: (revision: ReturnType<typeof revisionOf>) => void = () => undefined
    ) => {
      const { PagesRevisionPublished, ...page } = publicPage();
      const revision = PagesRevisionPublished.pageRevision;

      change(revision);

      return { ...page, revisions: [revision] };
    };
    const revisionOf = () =>
      publicPage().PagesRevisionPublished.pageRevision;

    beforeEach(() => findUnique.mockResolvedValue(published()));

    it('describes the publication in the catalogue shape', async () => {
      const snapshot = await events.snapshot('page-1');

      expect(snapshot).toEqual({
        pageId: 'page-1',
        url: 'https://example.com/about',
        title: 'About us',
        description: 'Who we are.',
        tags: [{ id: 'tag-1', tag: 'Winter' }],
        imageUrl: 'https://media.example.com/image-1',
        publishedAt: '2026-12-08T06:00:00.000Z',
      });
      expect(parseWebhookEventData('page.published', snapshot)).toEqual(
        snapshot
      );
    });

    it('reads the newest revision that has a publication time', async () => {
      await events.snapshot('page-1');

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

      await expect(events.snapshot('page-1')).resolves.toMatchObject({
        title: 'About us',
        publishedAt: later.toISOString(),
      });
    });

    it('has no image URL for a page without an image', async () => {
      findUnique.mockResolvedValue(
        published(revision => {
          revision.image = null as never;
        })
      );

      await expect(events.snapshot('page-1')).resolves.toMatchObject({
        imageUrl: null,
      });
    });

    it.each([
      ['does not exist', null],
      ['has no published revision', { ...published(), revisions: [] }],
    ])('is null when the page %s', async (_, page) => {
      findUnique.mockResolvedValue(page);

      await expect(events.snapshot('page-1')).resolves.toBeNull();
    });
  });
});
