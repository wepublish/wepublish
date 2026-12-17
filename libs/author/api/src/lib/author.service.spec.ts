import { AuthorService } from './author.service';

describe('AuthorService.updateAuthor', () => {
  const setup = () => {
    const update = vi.fn().mockResolvedValue({ id: 'a1' });
    const service = new AuthorService(
      { author: { update } } as any,
      { invalidate: vi.fn() } as any
    );
    Object.assign(service, {
      __DATALOADER__AuthorDataloaderService: { prime: vi.fn() },
    });

    return { service, saved: () => update.mock.calls[0][0].data };
  };

  it('keeps tags and links that are left out', async () => {
    const { service, saved } = setup();

    await service.updateAuthor({ id: 'a1', name: 'Anna Muster' });

    expect(saved()).toEqual({ name: 'Anna Muster' });
  });

  it('replaces tags and links that are given, also by none', async () => {
    const { service, saved } = setup();

    await service.updateAuthor({ id: 'a1', tagIds: [], links: [] });

    expect(saved()).toMatchObject({
      links: { deleteMany: { authorId: { equals: 'a1' } }, create: [] },
      tags: {
        deleteMany: { tagId: { notIn: [] } },
        createMany: { data: [] },
      },
    });
  });
});
