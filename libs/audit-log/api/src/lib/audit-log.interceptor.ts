import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlContextType, GqlExecutionContext } from '@nestjs/graphql';
import { AuditLogActorType, Prisma } from '@prisma/client';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { COLLAB_CO_EDITORS_HEADER, Permission } from '@wepublish/permissions';
import { logger } from '@wepublish/utils/api';
import { Observable, tap } from 'rxjs';
import { AUDIT_LOG_METADATA_KEY, AuditLogOptions } from './audit-log.decorator';
import { AuditLogService } from './audit-log.service';
import {
  deriveAction,
  deriveEntity,
  deriveRecordId,
} from './derive-audit-entry';

type Actor = Pick<
  Prisma.AuditLogCreateInput,
  | 'actorType'
  | 'userId'
  | 'userEmail'
  | 'tokenName'
  | 'sessionId'
  | 'impersonatedBy'
>;

export const describeActor = (session: AuthSession | undefined): Actor => {
  if (session?.type === AuthSessionType.ApiToken) {
    // The key acted, on behalf of the user who created it.
    return {
      actorType: AuditLogActorType.token,
      userId: session.createdBy.id,
      userEmail: session.createdBy.email,
      tokenName: session.name,
      sessionId: session.id,
      impersonatedBy: null,
    };
  }

  if (session?.type === AuthSessionType.Token) {
    return {
      actorType: AuditLogActorType.token,
      userId: null,
      userEmail: null,
      tokenName: session.name,
      sessionId: session.id,
      impersonatedBy: null,
    };
  }

  if (session?.type === AuthSessionType.User) {
    return {
      actorType: AuditLogActorType.user,
      userId: session.user.id,
      userEmail: session.user.email,
      // the MCP client, when the person acted through /mcp
      tokenName: session.mcpClient ?? null,
      sessionId: session.id,
      impersonatedBy: session.impersonatedBy ?? null,
    };
  }

  return {
    actorType: AuditLogActorType.user,
    userId: null,
    userEmail: null,
    tokenName: null,
    sessionId: null,
    impersonatedBy: null,
  };
};

const MAX_CO_EDITORS = 50;
const USER_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const coEditorsOf = (header: unknown, session: AuthSession | undefined) => {
  if (session?.type !== AuthSessionType.User || typeof header !== 'string') {
    return [];
  }

  const ids = header
    .split(',')
    .map(id => id.trim())
    .filter(id => USER_ID.test(id) && id !== session.user.id);

  return [...new Set(ids)].slice(0, MAX_CO_EDITORS);
};

@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  constructor(
    private reflector: Reflector,
    private auditLogService: AuditLogService
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType<GqlContextType>() !== 'graphql') {
      return next.handle();
    }

    const gqlContext = GqlExecutionContext.create(context);
    const info = gqlContext.getInfo();

    if (info?.operation?.operation !== 'mutation') {
      return next.handle();
    }

    const options = this.reflector.getAllAndOverride<AuditLogOptions>(
      AUDIT_LOG_METADATA_KEY,
      [context.getHandler(), context.getClass()]
    );

    if (options?.skip) {
      return next.handle();
    }

    const permissions = this.reflector.getAllAndMerge<Permission[]>(
      PERMISSIONS_METADATA_KEY,
      [context.getHandler(), context.getClass()]
    );

    if (!permissions?.length) {
      return next.handle();
    }

    const mutation = info.fieldName as string;
    const args = gqlContext.getArgs();
    const request = gqlContext.getContext()?.req;
    const entry = {
      mutation,
      action: options?.action ?? deriveAction(mutation),
      entity: options?.entity ?? deriveEntity(mutation),
      ...describeActor(request?.user),
    };
    const coEditors = coEditorsOf(
      request?.headers?.[COLLAB_CO_EDITORS_HEADER],
      request?.user
    );

    return next.handle().pipe(
      tap({
        next: result => {
          this.record(
            {
              ...entry,
              recordId: deriveRecordId(args, result),
              success: true,
            },
            coEditors
          );
        },
        error: (error: Error) => {
          this.record(
            {
              ...entry,
              recordId: deriveRecordId(args, undefined),
              success: false,
              errorMessage: error?.message ?? null,
            },
            coEditors
          );
        },
      })
    );
  }

  private record(entry: Prisma.AuditLogCreateInput, coEditors: string[]) {
    try {
      void this.auditLogService.record(entry, coEditors);
    } catch (error) {
      logger('audit-log').error(
        `Could not record audit log entry for ${entry.mutation}: ${
          (error as Error).message
        }`
      );
    }
  }
}
