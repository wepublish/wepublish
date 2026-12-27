import { ImageResolver } from './image.resolver';
import { ImageService } from './image.service';

describe('portraits of users', () => {
  const setup = () => {
    const prisma = {
      image: {
        count: vi.fn().mockResolvedValue(0),
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new ImageService(prisma as any, {} as any, {} as any);
    Object.assign(service, {
      __DATALOADER__ImageDataloaderService: { prime: vi.fn() },
    });
    const resolver = new ImageResolver(
      service,
      { load: vi.fn().mockResolvedValue({ id: 'i1' }) } as any,
      {} as any,
      service
    );

    return { prisma, resolver };
  };

  it('are left out of the list, also of the count, when the request must not see personal data', async () => {
    const { prisma, resolver } = setup();

    await resolver.images({ filter: { title: 'meier' } } as any, {
      req: { withoutPersonalData: true },
    });

    for (const query of [prisma.image.count, prisma.image.findMany]) {
      expect(query.mock.calls[0][0].where.AND).toContainEqual({
        users: { none: {} },
        Comment: { none: {} },
        portrait: { is: null },
      });
    }
  });

  it('are left out of the images with a tag, when the request must not see personal data', async () => {
    const { prisma, resolver } = setup();

    await resolver.getImagesByTag('team', {
      req: { withoutPersonalData: true },
    });

    expect(prisma.image.findMany.mock.calls[0][0].where).toEqual({
      AND: [
        { tags: { has: 'team' } },
        {
          users: { none: {} },
          Comment: { none: {} },
          portrait: { is: null },
        },
      ],
    });
  });

  it('are not there by id, when the request must not see personal data', async () => {
    const { prisma, resolver } = setup();
    const context = { req: { withoutPersonalData: true } };

    await expect(resolver.image('i1', context)).resolves.toEqual({ id: 'i1' });
    expect(prisma.image.findFirst.mock.calls[0][0].where).toEqual({
      id: 'i1',
      OR: [
        { users: { some: {} } },
        { Comment: { some: {} } },
        { portrait: { isNot: null } },
      ],
    });

    prisma.image.findFirst.mockResolvedValue({ id: 'i1' });

    await expect(resolver.image('i1', context)).rejects.toThrow(/not found/);
  });

  it('are read by id and by tag without a question elsewhere', async () => {
    const { prisma, resolver } = setup();

    await expect(resolver.image('i1', {})).resolves.toEqual({ id: 'i1' });
    expect(prisma.image.findFirst).not.toHaveBeenCalled();

    await resolver.getImagesByTag('team', {});
    expect(prisma.image.findMany.mock.calls[0][0].where).toEqual({
      AND: [{ tags: { has: 'team' } }],
    });
  });

  it.each([{ req: {} }, {}])('stay in the editor: %j', async context => {
    const { prisma, resolver } = setup();

    await resolver.images({} as any, context);

    expect(
      JSON.stringify(prisma.image.findMany.mock.calls[0][0].where)
    ).not.toContain('users');
  });
});
