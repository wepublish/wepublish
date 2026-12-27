import {
  Field,
  GraphQLISODateTime,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  DeliveryPreferenceOrigin,
  DeliverySuggestionKind,
  EmailQualityLevel,
  MailChannel,
} from '@prisma/client';
import { GraphQLJSONObject } from 'graphql-type-json';
import {
  MailEmailSegment,
  MailLogRecipient,
  MailSegmentCount,
} from '../mail-send/mail-send.model';

registerEnumType(DeliveryPreferenceOrigin, {
  name: 'DeliveryPreferenceOrigin',
  description:
    'manual: set by an admin, final until an admin changes it. suggestion: set by confirming a suggestion, may be suggested back. userChoice: the person asked for this channel themselves; never suggested away and left alone by a switch of a whole audience.',
  valuesMap: {
    userChoice: {
      description:
        'The person asked for this channel themselves; never suggested away and left alone by a switch of a whole audience.',
    },
  },
});

registerEnumType(DeliverySuggestionKind, {
  name: 'DeliverySuggestionKind',
  description: 'toLetter: move to printed letters. toMail: move back to mail.',
});

@ObjectType({
  description:
    'The API key that did something on behalf of the user named next to it.',
})
export class ActingApiToken {
  @Field()
  id!: string;

  @Field()
  name!: string;
}

@ObjectType()
export class UserDeliveryPreferenceModel {
  @Field(() => MailChannel, {
    description: 'How automated subscription mails reach this user.',
  })
  channel!: MailChannel;

  @Field(() => DeliveryPreferenceOrigin, { nullable: true })
  origin?: DeliveryPreferenceOrigin | null;

  @Field(() => String, { nullable: true })
  reason?: string | null;

  @Field(() => GraphQLISODateTime, { nullable: true })
  changedAt?: Date | null;

  @Field(() => MailLogRecipient, { nullable: true })
  changedBy?: MailLogRecipient | null;

  @Field(() => ActingApiToken, {
    nullable: true,
    description:
      'Set when an API key made the change on behalf of `changedBy`.',
  })
  changedByApiToken?: ActingApiToken | null;

  @Field({
    description:
      'Whether the postal address is complete enough for letters; letters cannot be chosen otherwise.',
  })
  canReceiveLetters!: boolean;

  @Field(() => MailEmailSegment, {
    description:
      'How the email address fares: a placeholder or dead address is not reached by email, though email may still be chosen.',
  })
  emailSegment!: MailEmailSegment;
}

@ObjectType({ description: 'One person and how their messages reach them.' })
export class DeliveryChannelUserModel extends UserDeliveryPreferenceModel {
  @Field(() => MailLogRecipient)
  user!: MailLogRecipient;
}

@ObjectType()
export class PaginatedDeliveryChannelUsers {
  @Field(() => [DeliveryChannelUserModel])
  nodes!: DeliveryChannelUserModel[];

  @Field(() => Int)
  totalCount!: number;
}

@ObjectType()
export class DeliveryChannelCount {
  @Field(() => MailChannel)
  channel!: MailChannel;

  @Field(() => Int, {
    description:
      'People on this channel; mail also counts everyone without a decision.',
  })
  userCount!: number;
}

@ObjectType()
export class DeliverySuggestionEmailQuality {
  @Field(() => EmailQualityLevel)
  level!: EmailQualityLevel;

  @Field()
  reason!: string;

  @Field(() => GraphQLISODateTime)
  since!: Date;
}

@ObjectType()
export class DeliverySuggestionModel {
  @Field()
  id!: string;

  @Field(() => DeliverySuggestionKind)
  kind!: DeliverySuggestionKind;

  @Field({ description: 'Why, e.g. emailQuality:dead or placeholderEmail.' })
  reason!: string;

  @Field(() => GraphQLISODateTime, { description: 'Suggested since.' })
  createdAt!: Date;

  @Field(() => MailLogRecipient)
  user!: MailLogRecipient;

  @Field(() => DeliverySuggestionEmailQuality, { nullable: true })
  emailQuality?: DeliverySuggestionEmailQuality | null;
}

@ObjectType()
export class PaginatedDeliverySuggestions {
  @Field(() => [DeliverySuggestionModel])
  nodes!: DeliverySuggestionModel[];

  @Field(() => Int)
  totalCount!: number;
}

@InputType()
export class DeliverySuggestionFilter {
  @Field(() => [String], {
    nullable: true,
    description:
      'Any of these reasons: placeholderEmail, the evidence type behind the email status (e.g. hardBounce, login), or none.',
  })
  reasons?: string[] | null;

  @Field(() => GraphQLISODateTime, {
    nullable: true,
    description: 'Email status since, from.',
  })
  emailSinceFrom?: Date | null;

  @Field(() => GraphQLISODateTime, {
    nullable: true,
    description: 'Email status since, to.',
  })
  emailSinceTo?: Date | null;

  @Field(() => GraphQLISODateTime, {
    nullable: true,
    description: 'Suggested since, from.',
  })
  createdFrom?: Date | null;

  @Field(() => GraphQLISODateTime, {
    nullable: true,
    description: 'Suggested since, to.',
  })
  createdTo?: Date | null;
}

@ObjectType()
export class DeliverySuggestionReasonCount {
  @Field({
    description: 'A reason as DeliverySuggestionFilter.reasons takes it.',
  })
  reason!: string;

  @Field(() => Int)
  count!: number;
}

@ObjectType()
export class DeliverySuggestionCounts {
  @Field(() => Int)
  toLetter!: number;

  @Field(() => Int)
  toMail!: number;
}

@ObjectType()
export class DeliveryModeAudiencePreview {
  @Field(() => Int, { description: 'People in the audience.' })
  userCount!: number;

  @Field(() => Int, {
    description:
      'People without a usable postal address; they are skipped when moving to letters.',
  })
  withoutAddressCount!: number;

  @Field(() => Int, {
    description:
      'People who asked for another channel themselves; a bulk switch leaves them alone.',
  })
  userChoiceCount!: number;

  @Field(() => [MailSegmentCount], {
    description: 'How the people split by email segment.',
  })
  segments!: MailSegmentCount[];
}

@ObjectType({
  description:
    'One bulk switch of an audience, kept for the record with the filter that chose them.',
})
export class DeliveryModeBulkChangeModel {
  @Field()
  id!: string;

  @Field(() => GraphQLISODateTime)
  createdAt!: Date;

  @Field(() => MailChannel)
  channel!: MailChannel;

  @Field(() => GraphQLJSONObject, {
    description: 'The MailAudienceInput that was applied.',
  })
  audience!: Record<string, unknown>;

  @Field(() => Int, { description: 'People the filter matched.' })
  userCount!: number;

  @Field(() => Int)
  changed!: number;

  @Field(() => Int)
  skippedWithoutAddress!: number;

  @Field(() => Int, {
    description: 'People left on the channel they asked for themselves.',
  })
  skippedUserChoice!: number;

  @Field(() => MailLogRecipient, { nullable: true })
  changedBy?: MailLogRecipient | null;

  @Field(() => ActingApiToken, {
    nullable: true,
    description:
      'Set when an API key made the change on behalf of `changedBy`.',
  })
  changedByApiToken?: ActingApiToken | null;
}

@ObjectType()
export class PaginatedDeliveryModeBulkChanges {
  @Field(() => [DeliveryModeBulkChangeModel])
  nodes!: DeliveryModeBulkChangeModel[];

  @Field(() => Int)
  totalCount!: number;
}

@ObjectType()
export class DeliveryModeBulkResult {
  @Field(() => Int)
  changed!: number;

  @Field(() => Int)
  skippedWithoutAddress!: number;

  @Field(() => Int, {
    description: 'People left on the channel they asked for themselves.',
  })
  skippedUserChoice!: number;
}

@ObjectType()
export class DeliverySuggestionConfirmAllResult {
  @Field(() => Int)
  confirmed!: number;

  @Field(() => Int, { description: 'Suggestions that no longer applied.' })
  skipped!: number;
}

@ObjectType()
export class DeliverySuggestionRecomputeResult {
  @Field(() => Int)
  toLetter!: number;

  @Field(() => Int)
  toMail!: number;

  @Field(() => Int, { description: 'Suggestions that no longer apply.' })
  removed!: number;

  @Field({
    description:
      'True when nothing was computed because no letter integration is set up (letterChannelAvailable is false); the counts are then 0 and mean nothing.',
  })
  skipped!: boolean;
}
