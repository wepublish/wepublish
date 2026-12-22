import { ProfileService } from './profile.service';
import { UserService } from './user.service';

describe('the photo of a user', () => {
  const setup = () => {
    const calls: string[] = [];
    const remember = vi.fn(async () => {
      calls.push('remember');
    });
    const save = vi.fn(async () => {
      calls.push('save');

      return { id: 'u1' };
    });
    const prisma = {
      portrait: { createMany: remember },
      user: {
        create: save,
        update: save,
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };
    const service = Object.assign(
      new (UserService as any)(prisma) as UserService,
      {
        sessionCache: { invalidate: vi.fn() },
        mailContext: {},
        __DATALOADER__UserDataloaderService: { prime: vi.fn() },
      }
    );

    return { calls, prisma, remember, service };
  };

  const remembered = {
    data: [{ imageId: 'i1' }],
    skipDuplicates: true,
  };

  it('is remembered as a portrait before a new user gets it', async () => {
    const { calls, remember, service } = setup();

    await service.createUser({
      name: 'Muster',
      email: 'anna@example.com',
      emailVerifiedAt: null,
      active: true,
      userImageID: 'i1',
      roleIDs: [],
      skipMail: true,
    } as any);

    expect(remember).toHaveBeenCalledWith(remembered);
    expect(calls).toEqual(['remember', 'save']);
  });

  it('is remembered as a portrait before a user changes to it', async () => {
    const { calls, remember, service } = setup();

    await service.updateUser({ id: 'u1', userImageID: 'i1' } as any);

    expect(remember).toHaveBeenCalledWith(remembered);
    expect(calls).toEqual(['remember', 'save']);
  });

  it.each([undefined, null])(
    'is not touched when the change does not set one: %s',
    async userImageID => {
      const { remember, service } = setup();

      await service.updateUser({ id: 'u1', name: 'Neu', userImageID } as any);

      expect(remember).not.toHaveBeenCalled();
    }
  );

  it('is remembered as a portrait when a reader uploads it', async () => {
    const uploadImage = vi.fn().mockResolvedValue({ id: 'i1' });
    const { prisma } = setup();
    const profile = new ProfileService(
      prisma as any,
      { uploadImage } as any,
      { invalidate: vi.fn() } as any,
      { invalidateComments: vi.fn() } as any
    );

    await profile.uploadUserProfileImage(
      { id: 'u1', userImageID: null } as any,
      { file: {} } as any
    );

    expect(uploadImage).toHaveBeenCalledWith({ file: {} }, { portrait: true });
  });
});
