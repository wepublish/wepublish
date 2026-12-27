import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditLogAction, AuditLogActorType, User } from '@prisma/client';
import { AuthSessionType, UserSession } from '@wepublish/authentication/api';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { COLLAB_CO_EDITORS_HEADER } from '@wepublish/permissions';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AUDIT_LOG_METADATA_KEY } from './audit-log.decorator';
import { AuditLogInterceptor, describeActor } from './audit-log.interceptor';
import { AuditLogService } from './audit-log.service';
import type { Mock } from 'vitest';

const CanDoSomething = {
  id: 'CAN_DO_SOMETHING',
  description: '',
  deprecated: false,
};

const user = { id: 'user-1', email: 'editor@example.com' } as User;

const userSession: UserSession = {
  type: AuthSessionType.User,
  id: 'session-1',
  token: 'token',
  createdAt: new Date(),
  expiresAt: new Date(),
  user,
  roles: [],
};

type ContextOverrides = {
  operation?: string;
  fieldName?: string;
  args?: unknown;
  session?: unknown;
  type?: string;
  headers?: Record<string, string>;
};

const createContext = ({
  operation = 'mutation',
  fieldName = 'updateArticle',
  args = { id: 'article-1' },
  session = userSession,
  type = 'graphql',
  headers = {},
}: ContextOverrides = {}) =>
  ({
    getType: () => type,
    getHandler: () => vi.fn(),
    getClass: () => class {},
    getArgs: () => [
      undefined,
      args,
      { req: { user: session, headers } },
      { operation: { operation }, fieldName },
    ],
  }) as unknown as ExecutionContext;

describe('describeActor', () => {
  it('describes a user session', () => {
    expect(describeActor(userSession)).toEqual({
      actorType: AuditLogActorType.user,
      userId: 'user-1',
      userEmail: 'editor@example.com',
      tokenName: null,
      sessionId: 'session-1',
      impersonatedBy: null,
    });
  });

  it('names the MCP client a user session acts through', () => {
    expect(
      describeActor({
        ...userSession,
        id: 'mcp:grant-1',
        mcpClient: 'Open WebUI',
      })
    ).toEqual({
      actorType: AuditLogActorType.user,
      userId: 'user-1',
      userEmail: 'editor@example.com',
      tokenName: 'Open WebUI',
      sessionId: 'mcp:grant-1',
      impersonatedBy: null,
    });
  });

  it('carries impersonation through', () => {
    expect(
      describeActor({ ...userSession, impersonatedBy: 'admin-9' })
    ).toMatchObject({
      userId: 'user-1',
      impersonatedBy: 'admin-9',
    });
  });

  it('describes a token session', () => {
    expect(
      describeActor({
        type: AuthSessionType.Token,
        id: 'token-1',
        name: 'Peering Token',
        token: 'secret',
        roles: [],
      })
    ).toEqual({
      actorType: AuditLogActorType.token,
      userId: null,
      userEmail: null,
      tokenName: 'Peering Token',
      sessionId: 'token-1',
      impersonatedBy: null,
    });
  });

  it('names both the api key and the user who created it', () => {
    expect(
      describeActor({
        type: AuthSessionType.ApiToken,
        id: 'api-token-1',
        name: 'Print Import',
        token: 'secret',
        permissions: [],
        createdBy: { id: 'user-1', email: 'editor@example.com' },
      })
    ).toEqual({
      actorType: AuditLogActorType.token,
      userId: 'user-1',
      userEmail: 'editor@example.com',
      tokenName: 'Print Import',
      sessionId: 'api-token-1',
      impersonatedBy: null,
    });
  });

  it('describes an absent session without throwing', () => {
    expect(describeActor(undefined)).toMatchObject({
      userId: null,
      sessionId: null,
    });
  });
});

describe('AuditLogInterceptor', () => {
  let interceptor: AuditLogInterceptor;
  let reflector: Reflector;
  let auditLogService: { record: Mock };

  const permitted = (key: string) =>
    key === PERMISSIONS_METADATA_KEY ? [CanDoSomething] : [];

  beforeEach(() => {
    vi.clearAllMocks();
    auditLogService = { record: vi.fn().mockResolvedValue(undefined) };
    reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndMerge').mockImplementation(
      permitted as never
    );
    vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(
      undefined as never
    );

    interceptor = new AuditLogInterceptor(
      reflector,
      auditLogService as unknown as AuditLogService
    );
  });

  const run = async (
    context: ExecutionContext,
    handler = { handle: () => of({ id: 'article-1' }) }
  ) => firstValueFrom(interceptor.intercept(context, handler));

  it('records a permission gated mutation', async () => {
    await run(createContext());

    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: 'updateArticle',
        action: AuditLogAction.update,
        entity: 'Article',
        recordId: 'article-1',
        userId: 'user-1',
        sessionId: 'session-1',
        success: true,
      }),
      []
    );
  });

  const CO_EDITOR = '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c6d';
  const OTHER_CO_EDITOR = '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c6e';

  it('passes on the co-editors the editor names for a collaborative save', async () => {
    await run(
      createContext({
        headers: {
          [COLLAB_CO_EDITORS_HEADER]: `${CO_EDITOR}, ${OTHER_CO_EDITOR},${CO_EDITOR}`,
        },
      })
    );

    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ mutation: 'updateArticle' }),
      [CO_EDITOR, OTHER_CO_EDITOR]
    );
  });

  it('drops co-editor ids that are no ids, the actor itself, and any beyond fifty', async () => {
    const many = Array.from(
      { length: 60 },
      (_, i) => `019b2c3d-4e5f-7a8b-9c0d-${String(i).padStart(12, '0')}`
    );

    await run(
      createContext({
        session: {
          ...userSession,
          user: { ...user, id: CO_EDITOR },
        },
        headers: {
          [COLLAB_CO_EDITORS_HEADER]: [
            CO_EDITOR,
            'not-an-id',
            "x' OR 1=1",
            ...many,
          ].join(','),
        },
      })
    );

    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.anything(),
      many.slice(0, 50)
    );
  });

  it('takes no co-editors from a token', async () => {
    await run(
      createContext({
        session: { ...userSession, type: AuthSessionType.Token, name: 'peer' },
        headers: { [COLLAB_CO_EDITORS_HEADER]: CO_EDITOR },
      })
    );

    expect(auditLogService.record).toHaveBeenCalledWith(expect.anything(), []);
  });

  it('does not record a mutation without permission metadata', async () => {
    vi.spyOn(reflector, 'getAllAndMerge').mockReturnValue([] as never);

    await run(createContext());

    expect(auditLogService.record).not.toHaveBeenCalled();
  });

  it('does not record queries', async () => {
    await run(createContext({ operation: 'query' }));

    expect(auditLogService.record).not.toHaveBeenCalled();
  });

  it('does not record outside of graphql', async () => {
    await run(createContext({ type: 'http' }));

    expect(auditLogService.record).not.toHaveBeenCalled();
  });

  it('honours an explicit skip', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation(
      (key: unknown) =>
        key === AUDIT_LOG_METADATA_KEY ?
          ({ skip: true } as never)
        : (undefined as never)
    );

    await run(createContext());

    expect(auditLogService.record).not.toHaveBeenCalled();
  });

  it('honours an entity and action override', async () => {
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation(
      (key: unknown) =>
        key === AUDIT_LOG_METADATA_KEY ?
          ({ entity: 'Paywall', action: AuditLogAction.delete } as never)
        : (undefined as never)
    );

    await run(createContext({ fieldName: 'sendSomething' }));

    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'Paywall',
        action: AuditLogAction.delete,
      }),
      []
    );
  });

  it('takes the record id from the result when the args carry none', async () => {
    await run(createContext({ fieldName: 'createArticle', args: {} }), {
      handle: () => of({ id: 'new-article' }),
    });

    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditLogAction.create,
        recordId: 'new-article',
      }),
      []
    );
  });

  it('records a failed mutation and rethrows the error', async () => {
    const failure = new Error('not allowed');

    await expect(
      run(createContext(), { handle: () => throwError(() => failure) })
    ).rejects.toThrow('not allowed');

    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        mutation: 'updateArticle',
        success: false,
        errorMessage: 'not allowed',
      }),
      []
    );
  });

  it('does not break the mutation when recording throws', async () => {
    auditLogService.record.mockImplementation(() => {
      throw new Error('audit log down');
    });

    await expect(run(createContext())).resolves.toEqual({ id: 'article-1' });
  });
});
