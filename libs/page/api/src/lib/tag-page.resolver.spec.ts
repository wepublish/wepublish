import { Test } from '@nestjs/testing';
import { PrismaClient, Tag, TagType } from '@prisma/client';
import { TagPageResolver } from './tag-page.resolver';

describe('TagPageResolver', () => {
  let resolver: TagPageResolver;
  const findFirst = vi.fn();

  beforeEach(async () => {
    findFirst.mockReset();

    const module = await Test.createTestingModule({
      providers: [
        TagPageResolver,
        { provide: PrismaClient, useValue: { page: { findFirst } } },
      ],
    }).compile();

    resolver = module.get(TagPageResolver);
  });

  const tag = (overrides: Partial<Tag> = {}) =>
    ({ id: 't1', tag: 'klima', type: TagType.Article, ...overrides }) as Tag;

  const where = () => findFirst.mock.lastCall?.[0].where;

  it('returns the page tagged p-<tag>', async () => {
    findFirst.mockResolvedValue({ id: 'page-1' });

    expect(await resolver.pageId(tag(), false)).toBe('page-1');
    expect(where().tags).toEqual({
      some: {
        tag: {
          type: TagType.Page,
          tag: { equals: 'p-klima', mode: 'insensitive' },
        },
      },
    });
  });

  it('only considers published pages', async () => {
    findFirst.mockResolvedValue(null);

    expect(await resolver.pageId(tag(), false)).toBeNull();
    expect(where().PagesRevisionPublished).toEqual({ isNot: null });
  });

  it('also considers unpublished pages in preview mode', async () => {
    findFirst.mockResolvedValue({ id: 'page-1' });

    expect(await resolver.pageId(tag(), true)).toBe('page-1');
    expect(where()).not.toHaveProperty('PagesRevisionPublished');
  });

  it.each([TagType.Page, TagType.Author, TagType.Comment, TagType.Event])(
    'returns no page for %s tags, which have no tag page',
    async type => {
      expect(await resolver.pageId(tag({ type }), false)).toBeNull();
      expect(findFirst).not.toHaveBeenCalled();
    }
  );
});
