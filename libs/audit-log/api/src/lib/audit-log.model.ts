import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { AuditLogAction, AuditLogActorType } from '@prisma/client';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';

registerEnumType(AuditLogAction, {
  name: 'AuditLogAction',
  description: 'Derived from the first word of the mutation name.',
  valuesMap: {
    create: { description: 'Also add, upload, import, duplicate, register.' },
    update: {
      description: 'Also patch, publish, unpublish, approve, reject, cancel.',
    },
    delete: { description: 'Also remove, discard, revoke.' },
    other: { description: 'Any other first word, for example send.' },
  },
});
registerEnumType(AuditLogActorType, {
  name: 'AuditLogActorType',
  valuesMap: {
    user: { description: 'A person, also through an AI assistant.' },
    token: { description: 'An API token; userId is the person who made it.' },
  },
});

@ObjectType()
export class AuditLog {
  @Field()
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field()
  mutation!: string;

  @Field(() => AuditLogAction)
  action!: AuditLogAction;

  @Field(() => String, {
    nullable: true,
    description:
      'The mutation name without its first word, e.g. Article for updateArticle.',
  })
  entity!: string | null;

  @Field(() => String, { nullable: true })
  recordId!: string | null;

  @Field(() => AuditLogActorType)
  actorType!: AuditLogActorType;

  @Field(() => String, { nullable: true })
  userId!: string | null;

  @Field(() => String, { nullable: true })
  userEmail!: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'If actorType is token: the API token. If it is user: the AI application that did it for the person. Null: the person did it themselves.',
  })
  tokenName!: string | null;

  @Field(() => String, { nullable: true })
  sessionId!: string | null;

  @Field(() => String, { nullable: true })
  impersonatedBy!: string | null;

  @Field(() => [String], {
    description:
      'Who edited the record along with the actor in a collaborative form since its last save, as the editor named them.',
  })
  coEditors!: string[];

  @Field()
  success!: boolean;

  @Field(() => String, { nullable: true })
  errorMessage!: string | null;
}

@ObjectType()
export class PaginatedAuditLogs extends PaginatedType(AuditLog) {
  @Field({
    description:
      'False when this installation does not provide an audit log, in which case nodes is empty and totalCount is zero.',
  })
  supported!: boolean;
}

@InputType()
export class AuditLogFilter {
  @Field(() => String, {
    nullable: true,
    description:
      'Case insensitive search across mutation, entity, record id, user email and token name.',
  })
  search?: string;

  @Field(() => String, { nullable: true })
  userId?: string;

  @Field(() => String, {
    nullable: true,
    description: 'Part of the address, case-insensitive.',
  })
  userEmail?: string;

  @Field(() => String, { nullable: true })
  sessionId?: string;

  @Field(() => String, {
    nullable: true,
    description: 'Exact and case-sensitive, e.g. Article, as in the entries.',
  })
  entity?: string;

  @Field(() => String, { nullable: true })
  recordId?: string;

  @Field(() => String, {
    nullable: true,
    description: 'Part of the mutation name, case-insensitive.',
  })
  mutation?: string;

  @Field(() => [AuditLogAction], {
    nullable: true,
    description: 'Any of these.',
  })
  actions?: AuditLogAction[];

  @Field(() => AuditLogActorType, { nullable: true })
  actorType?: AuditLogActorType;

  @Field(() => Boolean, { nullable: true })
  success?: boolean;

  @Field(() => Boolean, {
    nullable: true,
    description: 'Only entries where the actor was impersonating another user.',
  })
  impersonatedOnly?: boolean;

  @Field(() => Date, { nullable: true, description: 'At or after this time.' })
  from?: Date;

  @Field(() => Date, { nullable: true, description: 'At or before this time.' })
  to?: Date;
}

export enum AuditLogSort {
  CreatedAt = 'CreatedAt',
}

registerEnumType(AuditLogSort, { name: 'AuditLogSort' });

@ArgsType()
export class AuditLogListArgs {
  @Field(() => String, { nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;

  @Field(() => Int, { defaultValue: 10, description: TAKE_DESCRIPTION })
  take?: number;

  @Field(() => Int, { defaultValue: 0, description: 'Number of items to skip' })
  skip?: number;

  @Field(() => AuditLogFilter, {
    nullable: true,
    description: 'Filter for audit logs',
  })
  filter?: AuditLogFilter;

  @Field(() => AuditLogSort, {
    defaultValue: AuditLogSort.CreatedAt,
    description: 'Field to sort by',
  })
  sort?: AuditLogSort;

  @Field(() => SortOrder, {
    defaultValue: SortOrder.Descending,
    description: 'Sort order',
    nullable: true,
  })
  order?: SortOrder;
}
