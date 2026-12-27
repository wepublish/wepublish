import { Args, Query, Resolver } from '@nestjs/graphql';
import { Permissions } from '@wepublish/permissions/api';
import { CanGetAuditLogs } from '@wepublish/permissions';
import { AuditLogListArgs, PaginatedAuditLogs } from './audit-log.model';
import { AuditLogService } from './audit-log.service';

@Resolver(() => PaginatedAuditLogs)
export class AuditLogResolver {
  constructor(private auditLogService: AuditLogService) {}

  @Permissions(CanGetAuditLogs)
  @Query(() => PaginatedAuditLogs, {
    description: `Who changed what and when, newest first: each mutation with the person (userId) and the AI application or API token it went through (tokenName). The changes to one article, page or other record: filter: { recordId: <its id> }.`,
  })
  public auditLogs(@Args() args: AuditLogListArgs) {
    return this.auditLogService.getAuditLogsSafe(args);
  }
}
