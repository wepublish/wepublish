import { BadRequestException } from '@nestjs/common';
import { TagType } from '@prisma/client';
import { AuthorService } from './author.service';

type FakeTag = { id: string; tag: string; type: TagType; authorIds: string[] };

const tags: FakeTag[] = [
  { id: 'author-tag', tag: 'Redaktion', type: TagType.Author, authorIds: [] },
  { id: 'article-tag', tag: 'Politik', type: TagType.Article, authorIds: [] },
  {
    id: 'old-event-tag',
    tag: 'Konzert',
    type: TagType.Event,
    authorIds: ['a1'],
  },
];

const setup = () => {
  const findMany = vi.fn(async ({ where }: any) =>
    tags
      .filter(tag => where.id.in.includes(tag.id))
      .filter(tag => tag.type !== where.type.not)
      .filter(
        tag =>
          !where.authors || !tag.authorIds.includes(where.authors.none.authorId)
      )
      .map(({ id, tag, type }) => ({ id, tag, type }))
  );
  const update = vi.fn().mockResolvedValue({ id: 'a1' });
  const create = vi.fn().mockResolvedValue({ id: 'a2' });
  const service = new AuthorService(
    { author: { update, create }, tag: { findMany } } as any,
    { invalidate: vi.fn() } as any
  );
  Object.assign(service, {
    __DATALOADER__AuthorDataloaderService: { prime: vi.fn() },
  });

  return { service, findMany, update, create };
};

const newAuthor = {
  name: 'Anna Muster',
  slug: 'anna-muster',
  hideOnArticle: false,
  hideOnTeam: false,
  hideOnTeaser: false,
  links: [],
};

describe('AuthorService tag types', () => {
  it('refuses to give an author a tag of another type on updateAuthor', async () => {
    const { service, update } = setup();

    const saving = service.updateAuthor({
      id: 'a1',
      tagIds: ['author-tag', 'article-tag'],
    });

    await expect(saving).rejects.toBeInstanceOf(BadRequestException);
    await expect(saving).rejects.toThrow(
      'Tag "Politik" (article-tag) is of type Article; authors only take tags of type Author.'
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('refuses a tag of another type on createAuthor', async () => {
    const { service, create } = setup();

    await expect(
      service.createAuthor({ ...newAuthor, tagIds: ['article-tag'] })
    ).rejects.toThrow(
      'Tag "Politik" (article-tag) is of type Article; authors only take tags of type Author.'
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('accepts author tags', async () => {
    const { service, update, create } = setup();

    await service.updateAuthor({ id: 'a1', tagIds: ['author-tag'] });
    await service.createAuthor({ ...newAuthor, tagIds: ['author-tag'] });

    expect(update).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
  });

  it('keeps a tag of another type the author already has, so the editor can still save that author', async () => {
    const { service, update } = setup();

    await service.updateAuthor({
      id: 'a1',
      tagIds: ['author-tag', 'old-event-tag'],
    });

    expect(update).toHaveBeenCalledOnce();
  });

  it('does not look up tags when none are given', async () => {
    const { service, findMany } = setup();

    await service.updateAuthor({ id: 'a1', name: 'Anna Muster' });
    await service.updateAuthor({ id: 'a1', tagIds: [] });
    await service.createAuthor({ ...newAuthor, tagIds: [] });

    expect(findMany).not.toHaveBeenCalled();
  });
});
