import {
  ArgsType,
  Field,
  InputType,
  Int,
  ObjectType,
  OmitType,
  PartialType,
  PickType,
  registerEnumType,
} from '@nestjs/graphql';
import { GraphQLRichText } from '@wepublish/richtext/api';
import { VoteValue } from './poll.scalar';
import {
  CURSOR_ID_DESCRIPTION,
  PaginatedType,
  SortOrder,
  TAKE_DESCRIPTION,
} from '@wepublish/utils/api';
import { PollAnswer, PollAnswerInput } from './poll-answer.model';
import type { RichtextJSONDocument } from '@wepublish/richtext';

export enum PollSort {
  CreatedAt = 'CreatedAt',
  ModifiedAt = 'ModifiedAt',
  OpensAt = 'OpensAt',
}

registerEnumType(SortOrder, {
  name: 'SortOrder',
});

registerEnumType(PollSort, {
  name: 'PollSort',
});

@ObjectType()
export class Poll {
  @Field()
  id!: string;

  @Field(() => String, { nullable: true })
  question?: string;

  @Field(() => Date, { description: 'Votes before this time are refused.' })
  opensAt!: Date;

  @Field(() => Date, {
    nullable: true,
    description: 'Votes after this time are refused; null: open without end.',
  })
  closedAt?: Date;

  @Field(() => GraphQLRichText, { nullable: true })
  infoText?: RichtextJSONDocument;
}

@ObjectType()
export class PaginatedPolls extends PaginatedType(Poll) {}

@ObjectType()
export class PollExternalVote {
  @Field()
  id!: string;

  @Field()
  answerId!: string;

  @Field(() => VoteValue)
  amount!: number;
}

@InputType()
export class PollExternalVoteInput extends OmitType(
  PollExternalVote,
  ['answerId'] as const,
  InputType
) {}

@ArgsType()
export class CreatePollAnswerInput extends OmitType(
  PollAnswerInput,
  ['id'] as const,
  ArgsType
) {}

@ObjectType()
export class PollExternalVoteSource {
  @Field()
  id!: string;

  @Field(() => String, { nullable: true })
  source?: string | null;

  @Field(() => [PollExternalVote])
  voteAmounts!: PollExternalVote[];
}

@InputType()
export class PollExternalVoteSourceInput extends OmitType(
  PollExternalVoteSource,
  ['voteAmounts'] as const,
  InputType
) {
  @Field(() => [PollExternalVoteInput])
  voteAmounts!: PollExternalVoteInput[];
}

@ArgsType()
export class CreatePollExternalVoteSourceInput extends OmitType(
  PollExternalVoteSourceInput,
  ['id', 'voteAmounts'] as const,
  ArgsType
) {
  @Field()
  pollId!: string;
}

@ObjectType()
export class FullPoll extends Poll {
  @Field(() => [PollAnswer])
  answers!: PollAnswer[];

  @Field(() => [PollExternalVoteSource], {
    description:
      'Votes counted outside the website, e.g. ballot cards at an event: per source, the amount for each answer (voteAmounts, by answerId). They add to the votes of the answers.',
  })
  externalVoteSources!: PollExternalVoteSource[];
}

@InputType()
export class PollFilter {
  @Field({
    nullable: true,
    description: 'true: open for votes now. false does nothing.',
  })
  openOnly?: boolean;
}

@ArgsType()
export class PollListArgs {
  @Field(type => PollFilter, { nullable: true })
  filter?: PollFilter;

  @Field(type => PollSort, {
    nullable: true,
    defaultValue: PollSort.OpensAt,
  })
  sort?: PollSort;

  @Field(type => SortOrder, {
    nullable: true,
    defaultValue: SortOrder.Descending,
  })
  order?: SortOrder;

  @Field(type => Int, {
    nullable: true,
    defaultValue: 10,
    description: TAKE_DESCRIPTION,
  })
  take?: number;

  @Field(type => Int, { nullable: true, defaultValue: 0 })
  skip?: number;

  @Field({ nullable: true, description: CURSOR_ID_DESCRIPTION })
  cursorId?: string;
}

@ArgsType()
class PollInput extends PickType(
  Poll,
  ['opensAt', 'closedAt', 'infoText', 'question'] as const,
  ArgsType
) {}

@ArgsType()
export class CreatePollInput extends PollInput {
  @Field(() => [String], {
    nullable: true,
    description: 'The answers to choose from. Left out: two empty ones.',
  })
  answers?: string[];
}

@ArgsType()
export class UpdatePollInput extends PartialType(PollInput, ArgsType) {
  @Field()
  id!: string;

  @Field(() => [PollExternalVoteSourceInput], {
    nullable: true,
    description: 'Those to change, by their ids. Those left out stay.',
  })
  externalVoteSources?: PollExternalVoteSourceInput[];

  @Field(() => [PollAnswerInput], {
    nullable: true,
    description: 'Those to change, by their ids. Those left out stay.',
  })
  answers?: PollAnswerInput[];
}
