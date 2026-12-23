import { PrismaModule } from '@wepublish/nest-modules';
import { PrismaClient } from '@prisma/client';
import { TestingModule, Test } from '@nestjs/testing';
import { AuthenticationService } from './authentication.service';
import { AuthSession, AuthSessionType } from './auth-session';
import { NamespacedCache, NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { createHash } from 'crypto';
import {
  SESSION_CACHE_NAMESPACE,
  SessionCacheInvalidator,
} from './session-cache';

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let prisma: PrismaClient;
  let kv: NamespacedCache;
  let resets: NamespaceResets;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, NamespacedCacheTestingModule.forRoot()],
      providers: [AuthenticationService, SessionCacheInvalidator],
    }).compile();

    prisma = module.get<PrismaClient>(PrismaClient);
    kv = module.get(NamespacedCache);
    resets = module.get(NamespaceResets);
    service = module.get<AuthenticationService>(AuthenticationService);

    vi.spyOn(prisma.setting, 'findUnique').mockResolvedValue(null as any);
  });

  it('should return a token session', async () => {
    const tokenSpy = vi.spyOn(prisma.token, 'findFirst').mockReturnValue(
      Promise.resolve({
        id: '1234-1234',
        name: 'Foo Token',
        token: '1234',
        roleIDs: ['1234', '12345'],
      }) as any
    );
    const userRoleSpy = vi
      .spyOn(prisma.userRole, 'findMany')
      .mockReturnValue(Promise.resolve([]) as any);

    const result = await service.getPeerSession('1234');
    expect(result).toMatchSnapshot();
    expect(tokenSpy.mock.calls[0]).toMatchSnapshot();
    expect(userRoleSpy.mock.calls[0]).toMatchSnapshot();
  });

  it('should return a user session', async () => {
    const sessionSpy = vi.spyOn(prisma.session, 'findFirst').mockReturnValue(
      Promise.resolve({
        userID: '12345',
        origin: 'password',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        user: {
          id: '12345',
          email: 'test@example.com',
        },
      }) as any
    );
    const userRoleSpy = vi
      .spyOn(prisma.userRole, 'findMany')
      .mockReturnValue(Promise.resolve([]) as any);

    const result = await service.getUserSession('1234');
    expect(result).toMatchSnapshot();
    expect(sessionSpy.mock.calls[0]).toMatchSnapshot();
    expect(userRoleSpy.mock.calls[0]).toMatchSnapshot();
  });

  it('says when the person last proved who they are, where the login knows it', async () => {
    const authenticatedAt = new Date('2026-12-23T08:00:00.000Z');

    vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
      userID: '12345',
      origin: 'password',
      createdAt: new Date('2026-12-23T09:00:00.000Z'),
      authenticatedAt,
      user: { id: '12345', email: 'test@example.com' },
    } as any);
    vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);

    await expect(service.getUserSession('1234')).resolves.toMatchObject({
      authenticatedAt,
    });
  });

  it("should return null if user can't be found", async () => {
    const sessionSpy = vi.spyOn(prisma.session, 'findFirst').mockReturnValue(
      Promise.resolve({
        userID: '12345',
      }) as any
    );
    const userRoleSpy = vi
      .spyOn(prisma.userRole, 'findMany')
      .mockReturnValue(Promise.resolve([]) as any);

    const result = await service.getUserSession('1234');
    expect(result).toBeNull();
    expect(sessionSpy.mock.calls[0]).toMatchSnapshot();
    expect(userRoleSpy.mock.calls[0]).toMatchSnapshot();
  });

  it('should return that the session is valid if expiresAt is in the future', () => {
    const today = new Date();
    const future = new Date(today);
    future.setDate(future.getDate() + 5000);

    const session = {
      type: AuthSessionType.User,
      expiresAt: future,
      user: { id: 'user-1', active: true },
    } as AuthSession;

    const result = service.isSessionValid(session);
    expect(result).toBeTruthy();
  });

  it('should return that the session is invalid if the user is inactive', () => {
    const today = new Date();
    const future = new Date(today);
    future.setDate(future.getDate() + 5000);

    const session = {
      type: AuthSessionType.User,
      expiresAt: future,
      user: { active: false },
    } as AuthSession;

    const result = service.isSessionValid(session);
    expect(result).toBeFalsy();
  });

  it("should return that the session is valid if it's a token session", () => {
    const session = {
      type: AuthSessionType.Token,
    } as AuthSession;

    const result = service.isSessionValid(session);
    expect(result).toBeTruthy();
  });

  it('should return that the session is invalid if expiresAt is in the past', () => {
    const today = new Date();
    const past = new Date(today);
    past.setDate(past.getDate() - 5000);

    const session = {
      type: AuthSessionType.User,
      expiresAt: past,
      user: { active: true },
    } as AuthSession;

    const result = service.isSessionValid(session);
    expect(result).toBeFalsy();
  });

  it('should return that the session is invalid once the user was deactivated', () => {
    const session = {
      type: AuthSessionType.User,
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      user: { id: 'user-1', active: false },
    } as AuthSession;

    expect(service.isSessionValid(session)).toBeFalsy();
  });

  it("should return that the session is invalid if it's null", () => {
    const result = service.isSessionValid(null);
    expect(result).toBeFalsy();
  });

  describe('restricted sessions', () => {
    const codeSession = (overrides: Record<string, unknown> = {}) => ({
      id: 'session-1',
      token: 'secret-token',
      origin: 'purl',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      emailConfirmedAt: null,
      user: {
        id: 'user-1',
        email: 'reader@example.com',
        roleIDs: [],
        // Confirmed after the session started, by whoever owns the inbox.
        emailVerifiedAt: new Date('2026-06-01T00:00:00.000Z'),
      },
      ...overrides,
    });

    beforeEach(() => {
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
    });

    it('keeps a login-code session restricted when the account was confirmed by someone else', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        codeSession() as any
      );

      expect(await service.getUserSession('secret-token')).toMatchObject({
        restricted: true,
      });
    });

    it('frees a login-code session that confirmed an address itself', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        codeSession({ emailConfirmedAt: new Date() }) as any
      );

      expect(await service.getUserSession('secret-token')).toMatchObject({
        restricted: false,
      });
    });

    it('does not send staff with a placeholder address through the account setup', async () => {
      vi.spyOn(prisma.setting, 'findUnique').mockResolvedValue({
        value: '@placeholder.example',
      } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([
        { id: 'editors', permissionIDs: ['CAN_CREATE_ARTICLE'] },
      ] as any);
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        codeSession({
          origin: 'password',
          user: {
            id: 'user-1',
            email: 'staff@placeholder.example',
            roleIDs: ['editors'],
          },
        }) as any
      );

      expect(await service.getUserSession('secret-token')).toMatchObject({
        placeholderEmail: true,
        restricted: false,
      });
    });

    it('ends only the sessions of one kind of login, sparing one of them', async () => {
      const deleteMany = vi
        .spyOn(prisma.session, 'deleteMany')
        .mockResolvedValue({ count: 2 });

      await service.revokeUserSessions('user-1', {
        exceptSessionId: 'session-1',
        origin: 'purl',
      });

      expect(deleteMany).toHaveBeenCalledWith({
        where: {
          userID: 'user-1',
          id: { not: 'session-1' },
          origin: 'purl',
        },
      });
    });

    it('ends the MCP connections too when every session ends, and only then', async () => {
      vi.spyOn(prisma.session, 'deleteMany').mockResolvedValue({ count: 1 });
      const connections = vi
        .spyOn(prisma.mcpOAuthArtifact, 'deleteMany')
        .mockResolvedValue({ count: 2 });

      await service.revokeUserSessions('user-1', { exceptToken: 'token-1' });
      await service.revokeUserSessions('user-1', { exceptSessionId: 's-1' });
      await service.revokeUserSessions('user-1', { origin: 'purl' });
      expect(connections).not.toHaveBeenCalled();

      await service.revokeUserSessions('user-1');
      expect(connections).toHaveBeenCalledWith({
        where: { accountId: 'user-1' },
      });
    });
  });

  describe('session cache', () => {
    it("drops cached sessions when a user's sessions are revoked", async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue({
          id: 'session-1',
          token: 'secret-token',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          expiresAt: new Date('2030-01-01T00:00:00.000Z'),
          impersonatedBy: null,
          user: { id: 'user-1', roleIDs: [] },
        } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      vi.spyOn(prisma.session, 'deleteMany').mockResolvedValue({ count: 1 });
      vi.spyOn(prisma.mcpOAuthArtifact, 'deleteMany').mockResolvedValue({
        count: 0,
      });

      await service.getUserSession('secret-token');
      await service.revokeUserSessions('user-1');
      sessionSpy.mockResolvedValue(null);

      expect(await service.getUserSession('secret-token')).toBeNull();
    });

    it('forgets a revoked session also when ending the MCP connections fails', async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue({
          id: 'session-1',
          token: 'secret-token',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          expiresAt: new Date('2030-01-01T00:00:00.000Z'),
          impersonatedBy: null,
          user: { id: 'user-1', roleIDs: [] },
        } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      vi.spyOn(prisma.session, 'deleteMany').mockResolvedValue({ count: 1 });
      vi.spyOn(prisma.mcpOAuthArtifact, 'deleteMany').mockRejectedValue(
        new Error('connection lost')
      );

      await service.getUserSession('secret-token');
      await expect(service.revokeUserSessions('user-1')).rejects.toThrow(
        'connection lost'
      );
      sessionSpy.mockResolvedValue(null);

      expect(await service.getUserSession('secret-token')).toBeNull();
    });

    const userSession = {
      id: 'session-1',
      token: 'secret-token',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      impersonatedBy: null,
      user: { id: 'user-1', roleIDs: ['editor'] },
    };

    it('carries whether the session may impersonate', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue({
        ...userSession,
        canImpersonate: true,
      } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);

      const session = await service.getUserSession('secret-token');

      expect(session).toMatchObject({ canImpersonate: true });
    });

    it('reuses a cached user session instead of querying again', async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue(userSession as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);

      const first = await service.getUserSession('secret-token');
      const second = await service.getUserSession('secret-token');

      expect(sessionSpy).toHaveBeenCalledTimes(1);
      expect(second).toEqual(first);
      expect(
        second?.type === AuthSessionType.User && second.expiresAt
      ).toBeInstanceOf(Date);
    });

    it('keys cached sessions by a hash of the token, never by the token itself', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        userSession as any
      );
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      const cacheSpy = vi.spyOn(kv, 'getOrLoadNs');

      await service.getUserSession('secret-token');

      const [namespace, key] = cacheSpy.mock.calls[0];
      expect(namespace).toBe(SESSION_CACHE_NAMESPACE);
      expect(key).toBe(
        `user:${createHash('sha256').update('secret-token').digest('hex')}`
      );
      expect(key).not.toContain('secret-token');
    });

    it('leaves the token out of the cached user session but still returns it', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        userSession as any
      );
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      const cacheSpy = vi.spyOn(kv, 'getOrLoadNs');

      const session = await service.getUserSession('secret-token');
      const cached = await cacheSpy.mock.calls[0][2]();

      expect(session?.token).toBe('secret-token');
      expect(JSON.stringify(cached)).not.toContain('secret-token');
    });

    it('leaves the token out of the cached peer session but still returns it', async () => {
      vi.spyOn(prisma.token, 'findFirst').mockResolvedValue({
        id: 'token-1',
        name: 'Peer',
        token: 'secret-token',
        roleIDs: [],
      } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      const cacheSpy = vi.spyOn(kv, 'getOrLoadNs');

      const session = await service.getPeerSession('secret-token');
      const cached = await cacheSpy.mock.calls[0][2]();

      expect(session?.token).toBe('secret-token');
      expect(JSON.stringify(cached)).not.toContain('secret-token');
    });

    it('caches peer sessions apart from user sessions', async () => {
      vi.spyOn(prisma.token, 'findFirst').mockResolvedValue({
        id: 'token-1',
        name: 'Peer',
        token: 'secret-token',
        roleIDs: [],
      } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      const cacheSpy = vi.spyOn(kv, 'getOrLoadNs');

      await service.getPeerSession('secret-token');

      expect(cacheSpy.mock.calls[0][1]).toMatch(/^peer:/);
    });

    it('keeps user and peer sessions for 5 minutes, since every write to them clears the cache', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        userSession as any
      );
      vi.spyOn(prisma.token, 'findFirst').mockResolvedValue({
        id: 'token-1',
        name: 'Peer',
        token: 'peer-token',
        roleIDs: [],
      } as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
      const cacheSpy = vi.spyOn(kv, 'getOrLoadNs');

      await service.getUserSession('secret-token');
      await service.getPeerSession('peer-token');

      expect(cacheSpy.mock.calls.map(call => call[3])).toEqual([300, 300]);
    });

    it('does not cache unknown tokens', async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue(null);

      await service.getUserSession('unknown');
      await service.getUserSession('unknown');

      expect(sessionSpy).toHaveBeenCalledTimes(2);
    });

    it('loads the session again after the cache was cleared', async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue(userSession as any);
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);

      await service.getUserSession('secret-token');
      await new Promise(resolve => setTimeout(resolve, 2));
      await resets.reset(SESSION_CACHE_NAMESPACE);
      await service.getUserSession('secret-token');

      expect(sessionSpy).toHaveBeenCalledTimes(2);
    });
  });
});
