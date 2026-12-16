import { UserResolver } from './user.resolver';
import { UserService } from './user.service';

describe('UserResolver createUser', () => {
  // The mutation is the editor's and the importers' way to create a user,
  // so the user.created webhook reports it as created by staff.
  it('creates the user with the origin "staff"', async () => {
    const createUser = vi.fn().mockResolvedValue({ id: 'user-1' });
    const resolver = new UserResolver(
      { createUser } as unknown as UserService,
      {} as never,
      {} as never
    );
    const input = { email: 'reader@example.com' } as never;

    await resolver.createUser(input);

    expect(createUser).toHaveBeenCalledWith(input, 'staff');
  });
});
