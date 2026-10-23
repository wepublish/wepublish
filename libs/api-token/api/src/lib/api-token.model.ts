import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { PaginatedType, SortOrder } from '@wepublish/utils/api';

export enum ApiTokenSort {
  CreatedAt = 'CreatedAt',
  LastUsedAt = 'LastUsedAt',
  Name = 'Name',
  Status = 'Status',
  ScopeCount = 'ScopeCount',
  Owner = 'Owner',
  ExpiresAt = 'ExpiresAt',
}

registerEnumType(ApiTokenSort, {
  name: 'ApiTokenSort',
  description: `Status sorts working keys before expired and revoked ones (ascending). Owner sorts by the creator's name, then first name.`,
});

export enum ApiTokenStatus {
  Active = 'Active',
  Expired = 'Expired',
  Revoked = 'Revoked',
}

registerEnumType(ApiTokenStatus, {
  name: 'ApiTokenStatus',
  description: `A revoked token counts as revoked even once it has also expired.`,
});

export enum ApiTokenCreatorStateKind {
  Ok = 'Ok',
  Blocked = 'Blocked',
  Limited = 'Limited',
}

registerEnumType(ApiTokenCreatorStateKind, {
  name: 'ApiTokenCreatorStateKind',
  description: `What the user who created a key still allows it: everything it holds (ok), nothing (blocked: every call is refused), or only some of its permissions (limited).`,
});

export enum ApiTokenBlockedReason {
  CreatorMissing = 'CreatorMissing',
  CreatorInactive = 'CreatorInactive',
  CreatorMayNotCreateApiTokens = 'CreatorMayNotCreateApiTokens',
}

registerEnumType(ApiTokenBlockedReason, {
  name: 'ApiTokenBlockedReason',
});

@ObjectType({
  description: `A key acts on behalf of the user who created it. This is the check every call with the key goes through; expiry and revocation are separate.`,
})
export class ApiTokenCreatorState {
  @Field(() => ApiTokenCreatorStateKind)
  state!: ApiTokenCreatorStateKind;

  @Field(() => ApiTokenBlockedReason, { nullable: true })
  blockedReason?: ApiTokenBlockedReason | null;

  @Field(() => [String], {
    description: `Permissions of the key its creator no longer holds; calls that need one are refused.`,
  })
  missingScopes!: string[];
}

@ObjectType()
export class ApiToken {
  @Field(() => String)
  id!: string;

  @Field(() => Date)
  createdAt!: Date;

  @Field(() => Date)
  modifiedAt!: Date;

  @Field(() => String)
  name!: string;

  @Field(() => String, {
    description: `The non-secret start of the token`,
  })
  prefix!: string;

  @Field(() => [String], {
    description: `The permissions this token carries.`,
  })
  scopes!: string[];

  @Field(() => Date, {
    description: `When the token stops working.`,
  })
  expiresAt!: Date;

  @Field(() => Date, { nullable: true })
  revokedAt?: Date | null;

  @Field(() => Date, { nullable: true })
  lastUsedAt?: Date | null;

  @Field(() => String, { nullable: true })
  createdById?: string | null;

  @Field(() => String, {
    nullable: true,
    description: `The organization this token is bound to. A bound token acts as a member of that organization and of no other. Null for a platform token, which only its scopes limit.`,
  })
  organizationId?: string | null;
}

@ObjectType({
  description: `A newly created token. The secret is returned exactly once and cannot be retrieved again.`,
})
export class CreatedApiToken {
  @Field(() => ApiToken)
  apiToken!: ApiToken;

  @Field(() => String, {
    description: `The secret.`,
  })
  token!: string;
}

@ObjectType()
export class PaginatedApiTokens extends PaginatedType(ApiToken) {}

@ArgsType()
export class ApiTokenListArgs {
  @Field(() => ApiTokenSort, {
    nullable: true,
    defaultValue: ApiTokenSort.CreatedAt,
  })
  sort?: ApiTokenSort;

  @Field(() => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field(() => Int, { nullable: true, defaultValue: 10 })
  take?: number;

  @Field(() => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true })
  cursorId?: string;

  @Field({
    nullable: true,
    description: `Only tokens created by this user. Ignored without CAN_GET_ALL_API_TOKENS, which already limits you to your own.`,
  })
  createdById?: string;

  @Field(() => ApiTokenStatus, { nullable: true })
  status?: ApiTokenStatus;
}

@ArgsType()
export class CreateApiTokenArgs extends PickType(
  ApiToken,
  ['name', 'scopes', 'expiresAt'] as const,
  ArgsType
) {
  @Field(() => String, {
    nullable: true,
    description: `Binds the token to an organization you are a member of, or to any with CAN_UPDATE_OTHER_ORGANIZATIONS. A bound token cannot carry cross-organization permissions.`,
  })
  organizationId?: string | null;
}
