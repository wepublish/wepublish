import { PrismaModule } from '@wepublish/nest-modules';
import { OrganizationMemberRole, PrismaClient } from '@prisma/client';
import { TestingModule, Test } from '@nestjs/testing';
import { AuthenticationService } from './authentication.service';
import { AuthSession, AuthSessionType } from './auth-session';
import { NamespacedCache, NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { NamespacedCacheTestingModule } from '@wepublish/kv-ttl-cache/api/testing';
import { createHash } from 'crypto';
import { SESSION_CACHE_NAMESPACE } from './session-cache';

describe('AuthenticationService', () => {
  let service: AuthenticationService;
  let prisma: PrismaClient;
  let kv: NamespacedCache;
  let resets: NamespaceResets;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, NamespacedCacheTestingModule.forRoot()],
      providers: [AuthenticationService],
    }).compile();

    prisma = module.get<PrismaClient>(PrismaClient);
    kv = module.get(NamespacedCache);
    resets = module.get(NamespaceResets);
    service = module.get<AuthenticationService>(AuthenticationService);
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
        user: {
          id: '12345',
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

  describe('organisation membership', () => {
    const sessionOf = (
      organizationIds: string[],
      role: OrganizationMemberRole = OrganizationMemberRole.Member
    ) => ({
      id: 'session-1',
      token: 'secret-token',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      impersonatedBy: null,
      user: {
        id: 'user-1',
        roleIDs: [],
        organizationMemberships: organizationIds.map(organizationId => ({
          organizationId,
          role,
        })),
      },
    });

    beforeEach(() => {
      vi.spyOn(prisma.userRole, 'findMany').mockResolvedValue([]);
    });

    it('carries the organisations the user belongs to', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        sessionOf(['org-1', 'org-2']) as any
      );

      const session = await service.getUserSession('secret-token');

      expect(
        session?.type === AuthSessionType.User && session.organizationIds
      ).toEqual(['org-1', 'org-2']);
    });

    it('carries the role the user holds in each organisation', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        sessionOf(['org-1', 'org-2'], OrganizationMemberRole.Admin) as any
      );

      const session = await service.getUserSession('secret-token');

      expect(
        session?.type === AuthSessionType.User && session.organizationRoles
      ).toEqual({
        'org-1': OrganizationMemberRole.Admin,
        'org-2': OrganizationMemberRole.Admin,
      });
    });

    it('has no organisations when the user belongs to none', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        sessionOf([]) as any
      );

      const session = await service.getUserSession('secret-token');

      expect(
        session?.type === AuthSessionType.User && session.organizationIds
      ).toEqual([]);
    });

    it('loads memberships in the same query as the session', async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue(sessionOf(['org-1']) as any);
      const membershipSpy = vi.spyOn(prisma.organizationMember, 'findMany');

      await service.getUserSession('secret-token');

      const [args] = sessionSpy.mock.calls[0] as any;
      expect(args.include.user.include.organizationMemberships).toEqual({
        select: { organizationId: true, role: true },
      });
      expect(args.relationLoadStrategy).toBe('join');
      expect(membershipSpy).not.toHaveBeenCalled();
    });

    it('does not put membership rows on session.user', async () => {
      vi.spyOn(prisma.session, 'findFirst').mockResolvedValue(
        sessionOf(['org-1']) as any
      );

      const session = await service.getUserSession('secret-token');

      expect(
        session?.type === AuthSessionType.User && session.user
      ).not.toHaveProperty('organizationMemberships');
    });

    it('caches the organisation ids with the session', async () => {
      const sessionSpy = vi
        .spyOn(prisma.session, 'findFirst')
        .mockResolvedValue(sessionOf(['org-1']) as any);

      const first = await service.getUserSession('secret-token');
      const second = await service.getUserSession('secret-token');

      expect(sessionSpy).toHaveBeenCalledTimes(1);
      expect(
        second?.type === AuthSessionType.User && second.organizationIds
      ).toEqual(first?.type === AuthSessionType.User && first.organizationIds);
    });

    it('gives peer sessions no organisations', async () => {
      vi.spyOn(prisma.token, 'findFirst').mockResolvedValue({
        id: 'token-1',
        name: 'Peer',
        token: 'peer-token',
        roleIDs: [],
      } as any);

      const session = await service.getPeerSession('peer-token');

      expect(session).not.toHaveProperty('organizationIds');
    });
  });

  describe('session cache', () => {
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
