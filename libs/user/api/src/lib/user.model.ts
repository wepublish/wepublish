import {
  ArgsType,
  Field,
  InputType,
  Int,
  InterfaceType,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { EmailQualityLevel } from '@prisma/client';
import { Image } from '@wepublish/image/api';
import { Property, PropertyInput } from '@wepublish/property/api';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { UserRole } from './user-role.model';
import { ChallengeInput } from '@wepublish/challenge/api';
import { MailEmailSegment } from './email-segment';

@ObjectType()
export class UserAddress {
  @Field(() => String, { nullable: true })
  company?: string | null;

  @Field(() => String, { nullable: true })
  streetAddress?: string | null;

  @Field(() => String, { nullable: true })
  streetAddressNumber?: string | null;

  @Field(() => String, { nullable: true })
  streetAddress2?: string | null;

  @Field(() => String, { nullable: true })
  streetAddress2Number?: string | null;

  @Field(() => String, { nullable: true })
  zipCode?: string | null;

  @Field(() => String, { nullable: true })
  city?: string | null;

  @Field(() => String, { nullable: true })
  country?: string | null;
}

@ObjectType()
export class PaymentProviderCustomer {
  @Field()
  paymentProviderID!: string;

  @Field()
  customerID!: string;
}

@InterfaceType()
export abstract class BaseUser {
  @Field()
  id!: string;

  @Field({ description: 'The last name.' })
  name!: string;

  @Field(() => String, { nullable: true })
  firstName!: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Shown with the name in comments, for example a job title.',
  })
  flair!: string | null;

  @Field(() => String, { nullable: true })
  userImageID?: string | null;

  @Field(() => Image, { nullable: true })
  image?: Image | null;

  @Field(() => [String])
  roleIDs!: string[];

  @Field(() => [Property])
  properties?: Property[];

  @Field({ description: 'false: cannot log in. createUser always sets true.' })
  active!: boolean;
}

@ObjectType({
  implements: [BaseUser],
})
export class User extends BaseUser {}

@ObjectType({
  implements: [BaseUser],
})
export class SensitiveDataUser extends BaseUser {
  @Field(() => Date)
  createdAt!: Date;
  @Field(() => Date)
  modifiedAt!: Date;

  @Field(() => Date, { nullable: true })
  birthday?: Date;

  @Field()
  email!: string;
  @Field(() => Date, { nullable: true })
  emailVerifiedAt?: Date;

  @Field(() => String, {
    nullable: true,
    description:
      'New address that waits for confirmation; email stays in use until then.',
  })
  pendingEmail?: string | null;

  @Field(() => Date, { nullable: true })
  lastLogin?: Date;

  @Field(() => UserEmailQualityModel, {
    nullable: true,
    description:
      'How usable the address is, derived from bounces, logins and clicks. Null until evaluated, which counts as unknown.',
  })
  emailQuality?: UserEmailQualityModel | null;

  @Field(() => UserAddress, { nullable: true })
  address?: UserAddress | null;

  @Field({ nullable: true })
  note?: string;

  @Field(() => [String])
  permissions?: string[];

  @Field(() => [PaymentProviderCustomer], { nullable: true })
  paymentProviderCustomers?: PaymentProviderCustomer[];

  @Field(() => Boolean, {
    description: 'Whether two-factor authentication is enabled for this user.',
  })
  totpEnabled!: boolean;

  @Field(() => Boolean, {
    description:
      'Whether this user is exempt from the two-factor authentication requirement.',
  })
  totpExempt!: boolean;

  @Field(() => [UserRole])
  roles!: UserRole[];
}

registerEnumType(EmailQualityLevel, {
  name: 'EmailQualityLevel',
  description:
    'active: logged in or clicked recently. unknown: nothing decided. unresponsive: mails delivered, no reaction for a long time. dead: bounced, invalid, complained or unsubscribed.',
});

@ObjectType()
export class UserEmailQualityModel {
  @Field(() => EmailQualityLevel)
  level!: EmailQualityLevel;

  @Field({ description: 'The deciding evidence, e.g. hardBounce or login.' })
  reason!: string;

  @Field(() => Date, { description: 'When the level was first reached.' })
  since!: Date;
}

export enum UserSubscriptionStatus {
  Active = 'Active',
  Deactivated = 'Deactivated',
  Planned = 'Planned',
  Unpaid = 'Unpaid',
  Expired = 'Expired',
}

registerEnumType(UserSubscriptionStatus, {
  name: 'UserSubscriptionStatus',
  valuesMap: {
    Active: { description: 'Started, paid up and without a deactivation.' },
    Deactivated: {
      description:
        'Has a deactivation, whatever its reason and date, so also a cancellation that takes effect later while it still runs. Checked first: wins over the other states.',
    },
    Planned: { description: 'Starts in the future.' },
    Unpaid: { description: 'Never paid.' },
    Expired: {
      description: 'The paid time is over, but there is no deactivation.',
    },
  },
});

@ObjectType()
export class UserSubscriptionOverview {
  @Field()
  id!: string;

  @Field()
  memberPlanName!: string;

  @Field(() => UserSubscriptionStatus, {
    description:
      'Active means started and paid up, not merely not deactivated: imported subscriptions often expire without a deactivation.',
  })
  status!: UserSubscriptionStatus;
}

@ObjectType()
export class PaginatedSensitiveDataUsers extends PaginatedType(
  SensitiveDataUser
) {}

@InputType()
export class UserFilter {
  @Field(() => String, {
    nullable: true,
    description:
      'Part of the last name only. To search first name, email or address use text.',
  })
  name?: string;

  @Field(() => String, {
    nullable: true,
    description: 'Searches email, first name, name and address.',
  })
  text?: string;

  @Field(() => [String], {
    nullable: true,
    description:
      'Role ids; matches users with any of them. An empty list finds nobody.',
  })
  userRole?: string[];

  @Field(() => [MailEmailSegment], {
    nullable: true,
    description:
      'Any of these email segments; the same segments as the mail-send audience.',
  })
  emailSegments?: MailEmailSegment[];
}

export enum UserSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  Name = 'Name',
  FirstName = 'FirstName',
  SubscriptionCount = 'SubscriptionCount',
  EmailQuality = 'EmailQuality',
  EmailQualitySince = 'EmailQualitySince',
  PrintIssuesOwed = 'PrintIssuesOwed',
}

registerEnumType(UserSort, {
  name: 'UserSort',
  valuesMap: {
    Name: { description: 'By last name.' },
    EmailQuality: {
      description:
        'Ascending is best to worst: active, unknown, unresponsive, dead.',
    },
    EmailQualitySince: {
      description:
        'When the current email level was first reached; people without one come last.',
    },
    PrintIssuesOwed: {
      description:
        'Printed issues still to be sent. Without the print module: by creation date.',
    },
  },
});

@ArgsType()
export class UserListArgs {
  @Field(() => String, { nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;

  @Field(() => Int, { defaultValue: 10, description: TAKE_DESCRIPTION })
  take?: number;

  @Field(() => Int, { defaultValue: 0, description: 'Number of items to skip' })
  skip?: number;

  @Field(() => UserFilter, { nullable: true, description: 'Filter for users' })
  filter?: UserFilter;

  @Field(() => UserSort, {
    defaultValue: UserSort.CreatedAt,
    description: 'Field to sort by',
  })
  sort?: UserSort;

  @Field(() => SortOrder, {
    defaultValue: SortOrder.Descending,
    description: 'Sort order',
    nullable: true,
  })
  order?: SortOrder;
}

@InputType()
export class UserAddressInput extends OmitType(
  UserAddress,
  [] as const,
  InputType
) {}

@ArgsType()
export class CreateUserInput extends PickType(
  SensitiveDataUser,
  [
    'firstName',
    'name',
    'birthday',
    'email',
    'emailVerifiedAt',
    'userImageID',
    'roleIDs',
    'flair',
    'active',
    'note',
  ] as const,
  ArgsType
) {
  @Field({ nullable: true })
  password?: string;

  @Field(() => UserAddressInput, { nullable: true })
  address?: UserAddressInput;

  @Field(type => [PropertyInput])
  properties!: PropertyInput[];

  @Field(() => Boolean, { nullable: true })
  totpExempt?: boolean;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'When true, suppress the ACCOUNT_CREATION welcome email. Useful for bulk imports and scripted user creation.',
  })
  skipMail?: boolean;
}

@ArgsType()
export class UpdateUserInput extends PartialType(
  OmitType(CreateUserInput, ['password', 'skipMail'] as const, ArgsType),
  ArgsType
) {
  @Field({ nullable: true })
  id?: string;
}

@ArgsType()
export class RegisterUserInput extends OmitType(
  CreateUserInput,
  [
    'active',
    'note',
    'emailVerifiedAt',
    'userImageID',
    'roleIDs',
    'properties',
    'totpExempt',
    'skipMail',
  ] as const,
  ArgsType
) {
  @Field(() => ChallengeInput)
  challengeAnswer!: ChallengeInput;
}

@ArgsType()
export class UpdateCurrentUserInput extends PartialType(
  OmitType(
    RegisterUserInput,
    ['email', 'password', 'challengeAnswer'] as const,
    ArgsType
  ),
  ArgsType
) {}
