import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  AIProviderType,
  EditorialAgentFindingSeverity,
  EditorialAgentRunStatus,
} from '@prisma/client';

registerEnumType(EditorialAgentRunStatus, {
  name: 'EditorialAgentRunStatus',
});

registerEnumType(EditorialAgentFindingSeverity, {
  name: 'EditorialAgentFindingSeverity',
});

@ObjectType()
export class EditorialSubAgent {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field(() => String, {
    nullable: true,
    description: 'Set on the specialist assistants that ship with the CMS.',
  })
  key?: string | null;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field()
  prompt!: string;

  @Field()
  active!: boolean;

  @Field(() => Int)
  position!: number;
}

@ObjectType()
export class EditorialAgentRuleUser {
  @Field()
  id!: string;

  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  firstName?: string | null;
}

@ObjectType()
export class EditorialAgentRuleApiToken {
  @Field()
  id!: string;

  @Field()
  name!: string;
}

@ObjectType({
  description:
    'An instruction the newsroom added to the prompts, usually from a finding it no longer wants.',
})
export class EditorialAgentRule {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field()
  modifiedAt!: Date;

  @Field()
  text!: string;

  @Field({ description: 'Only rules that are switched on reach the model.' })
  active!: boolean;

  @Field({
    description:
      'Found in the published articles and still waiting for a decision.',
  })
  proposed!: boolean;

  @Field(() => Int, {
    nullable: true,
    description:
      'In how many of `readArticles` it was seen; empty = a person wrote the rule.',
  })
  seenInArticles?: number | null;

  @Field(() => Int, { nullable: true })
  readArticles?: number | null;

  @Field(() => [String], {
    description: 'Passages from published articles that show the rule.',
  })
  examples!: string[];

  @Field(() => String, {
    nullable: true,
    description: 'The assistant whose finding the rule came from.',
  })
  sourceSubAgentName?: string | null;

  @Field(() => String, { nullable: true })
  sourceQuote?: string | null;

  @Field(() => String, { nullable: true })
  sourceMessage?: string | null;

  @Field(() => EditorialAgentRuleUser, { nullable: true })
  createdBy?: EditorialAgentRuleUser | null;

  @Field(() => EditorialAgentRuleApiToken, {
    nullable: true,
    description: 'Set when an API key did it on behalf of `createdBy`.',
  })
  createdByApiToken?: EditorialAgentRuleApiToken | null;

  @Field(() => EditorialAgentRuleUser, {
    nullable: true,
    description:
      'Who last changed the text or switched the rule on or off; empty until then.',
  })
  modifiedBy?: EditorialAgentRuleUser | null;

  @Field(() => EditorialAgentRuleApiToken, {
    nullable: true,
    description: 'Set when an API key did it on behalf of `modifiedBy`.',
  })
  modifiedByApiToken?: EditorialAgentRuleApiToken | null;
}

@ObjectType()
export class EditorialAgent {
  @Field()
  id!: string;

  @Field()
  modifiedAt!: Date;

  @Field()
  name!: string;

  @Field({ description: 'Shared by every specialist assistant.' })
  prompt!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'The AI integration that answers; empty = the first configured one.',
  })
  providerId?: string | null;

  @Field(() => [EditorialSubAgent])
  subAgents!: EditorialSubAgent[];

  @Field(() => [EditorialAgentRule], {
    description: 'Oldest first, the order they are sent to the model in.',
  })
  rules!: EditorialAgentRule[];
}

@ObjectType()
export class EditorialAgentProvider {
  @Field()
  id!: string;

  @Field()
  name!: string;

  @Field(() => AIProviderType)
  type!: AIProviderType;

  @Field(() => String, { nullable: true })
  model?: string | null;

  @Field({ description: 'Whether its API key, model and url are complete.' })
  configured!: boolean;
}

@ArgsType()
export class UpdateEditorialAgentInput {
  @Field()
  prompt!: string;

  @Field(() => String, { nullable: true })
  providerId?: string | null;
}

@ArgsType()
export class CreateEditorialAgentRuleInput {
  @Field()
  text!: string;

  @Field(() => String, {
    nullable: true,
    description: 'The finding the rule comes from, kept with it as its origin.',
  })
  findingId?: string | null;
}

@ArgsType()
export class UpdateEditorialAgentRuleInput {
  @Field()
  id!: string;

  @Field()
  text!: string;

  @Field()
  active!: boolean;
}

@ArgsType()
export class CreateEditorialSubAgentInput {
  @Field()
  name!: string;

  @Field(() => String, { nullable: true })
  description?: string | null;

  @Field()
  prompt!: string;

  @Field()
  active!: boolean;
}

@ArgsType()
export class UpdateEditorialSubAgentInput extends CreateEditorialSubAgentInput {
  @Field()
  id!: string;
}

@ObjectType()
export class EditorialAgentFinding {
  @Field()
  id!: string;

  @Field(() => EditorialAgentFindingSeverity)
  severity!: EditorialAgentFindingSeverity;

  @Field(() => Int, {
    description:
      'How much the text gains when the author acts on it, from 0 to 100. Findings come sorted by it.',
  })
  relevance!: number;

  @Field(() => Int, {
    nullable: true,
    description:
      'Index of the block in the reviewed revision; empty = the whole text.',
  })
  blockIndex?: number | null;

  @Field(() => String, { nullable: true })
  quote?: string | null;

  @Field()
  message!: string;

  @Field(() => String, { nullable: true })
  suggestion?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The wording that can take the place of the quote as it is; empty when the fix needs a person.',
  })
  replacement?: string | null;

  @Field(() => Date, { nullable: true })
  resolvedAt?: Date | null;
}

@ObjectType()
export class EditorialSubAgentRun {
  @Field()
  id!: string;

  @Field(() => String, { nullable: true })
  subAgentId?: string | null;

  @Field()
  name!: string;

  @Field(() => EditorialAgentRunStatus)
  status!: EditorialAgentRunStatus;

  @Field(() => Date, { nullable: true })
  finishedAt?: Date | null;

  @Field(() => String, { nullable: true })
  summary?: string | null;

  @Field(() => String, { nullable: true })
  error?: string | null;

  @Field(() => String, { nullable: true })
  model?: string | null;

  @Field(() => [EditorialAgentFinding])
  findings!: EditorialAgentFinding[];
}

@ObjectType()
export class EditorialAgentRun {
  @Field()
  id!: string;

  @Field()
  createdAt!: Date;

  @Field(() => Date, { nullable: true })
  finishedAt?: Date | null;

  @Field(() => EditorialAgentRunStatus)
  status!: EditorialAgentRunStatus;

  @Field()
  articleId!: string;

  @Field(() => String, {
    nullable: true,
    description: 'The revision that was reviewed.',
  })
  articleRevisionId?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'Feedback to the author on the whole review, in at most four sentences. Written once every specialist assistant has answered.',
  })
  summary?: string | null;

  @Field(() => [EditorialSubAgentRun])
  subAgentRuns!: EditorialSubAgentRun[];
}

@ObjectType()
export class EditorialAgentEdit {
  @Field(() => Int, {
    description: 'Position in the list of blocks that was sent along.',
  })
  block!: number;

  @Field({ description: 'The passage to replace, word for word.' })
  original!: string;

  @Field()
  replacement!: string;
}

@ObjectType({
  description:
    'How the suggestion of a finding goes into the text. The editor puts it there; nothing is stored.',
})
export class EditorialAgentChange {
  @Field(() => [EditorialAgentEdit], {
    description: 'Empty when only a person can carry the suggestion out.',
  })
  edits!: EditorialAgentEdit[];

  @Field(() => String, {
    nullable: true,
    description: 'What the author still has to do, if anything.',
  })
  note?: string | null;
}

@ObjectType({
  description: 'How a review relates to another version of its article.',
})
export class EditorialAgentRunPlacement {
  @Field()
  runId!: string;

  @Field(() => [Int], {
    nullable: 'items',
    description:
      'For every block of the reviewed version, its position in the other one; empty = it is gone.',
  })
  positions!: (number | null)[];

  @Field(() => [String], {
    description: 'The findings whose quoted passage is no longer in the text.',
  })
  changedFindingIds!: string[];

  @Field(() => Int, {
    description: 'How much of the text the review has not seen, in percent.',
  })
  newTextShare!: number;
}
