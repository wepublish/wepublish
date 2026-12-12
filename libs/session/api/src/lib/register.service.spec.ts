import { MailContext } from '@wepublish/mail/api';
import { UserService } from '@wepublish/user/api';
import { RegisterService } from './register.service';
import { SessionService } from './session.service';

describe('RegisterService', () => {
  it('creates the user as a signup, for the user.created webhook', async () => {
    const user = { id: 'user-1' };
    const createUser = vi.fn().mockResolvedValue(user);
    const createUserSession = vi.fn().mockResolvedValue({ token: 'token' });
    const service = new RegisterService(
      { createUserSession } as unknown as SessionService,
      { createUser } as unknown as UserService,
      {} as MailContext
    );

    await service.registerMember({
      email: 'reader@example.com',
      password: 'a-long-Password-123',
      name: 'Reader',
    } as Parameters<RegisterService['registerMember']>[0]);

    expect(createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'reader@example.com', roleIDs: [] }),
      'signup'
    );
    expect(createUserSession).toHaveBeenCalledWith(user, {
      origin: 'register',
    });
  });
});
