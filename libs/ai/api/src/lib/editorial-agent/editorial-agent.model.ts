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
  description: 'How far a review, or the part of one assistant in it, is.',
  valuesMap: {
    RUNNING: { description: 'The assistants are still reading.' },
    COMPLETED: { description: 'Done; at least one assistant answered.' },
    FAILED: { description: 'No answer came; start another review.' },
    STOPPED: {
      description: 'A person stopped it. What was found until then stays.',
    },
  },
});

registerEnumType(EditorialAgentFindingSeverity, {
  name: 'EditorialAgentFindingSeverity',
  description: 'How serious a finding is.',
  valuesMap: {
    INFO: { description: 'A hint; the text also works without it.' },
    WARNING: { description: 'Should be looked at before publishing.' },
    CRITICAL: {
      description: 'A mistake or a risk that must not be published.',
    },
  },
});

@ObjectType({
  description:
    'One of the specialist assistants: it reviews a single aspect of an article, such as spelling or facts.',
})
export class EditorialSubAgent {
  @Field({ description: 'The id of the specialist assistant.' })
  id!: string;

  @Field({ description: 'When it was added.' })
  createdAt!: Date;

  @Field({ description: 'When it was last changed.' })
  modifiedAt!: Date;

  @Field(() => String, {
    nullable: true,
    description: 'Set on the specialist assistants that ship with the CMS.',
  })
  key?: string | null;

  @Field({ description: 'What the newsroom calls it.' })
  name!: string;

  @Field(() => String, {
    nullable: true,
    description: 'What it looks at, in a sentence for the newsroom.',
  })
  description?: string | null;

  @Field({
    description: 'What it checks and how, as an instruction to the AI.',
  })
  prompt!: string;

  @Field({ description: 'Whether it takes part in the next reviews.' })
  active!: boolean;

  @Field(() => Int, { description: 'Its place in the list, starting at 0.' })
  position!: number;
}

@ObjectType({
  description: 'A person who created or changed a rule.',
})
export class EditorialAgentRuleUser {
  @Field({ description: 'The id of the person.' })
  id!: string;

  @Field({ description: 'The last name.' })
  name!: string;

  @Field(() => String, {
    nullable: true,
    description: 'The first name.',
  })
  firstName?: string | null;
}

@ObjectType({
  description:
    'An API key that created or changed a rule on behalf of a person.',
})
export class EditorialAgentRuleApiToken {
  @Field({ description: 'The id of the API key.' })
  id!: string;

  @Field({ description: 'What the API key is called.' })
  name!: string;
}

@ObjectType({
  description:
    'An instruction the newsroom added to the prompts, usually from a finding it no longer wants.',
})
export class EditorialAgentRule {
  @Field({ description: 'The id of the rule.' })
  id!: string;

  @Field({ description: 'When it was added or suggested.' })
  createdAt!: Date;

  @Field({ description: 'When it was last changed.' })
  modifiedAt!: Date;

  @Field({ description: 'The rule as the assistants read it.' })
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

  @Field(() => Int, {
    nullable: true,
    description: 'How many articles the pass read that found it.',
  })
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

  @Field(() => String, {
    nullable: true,
    description:
      'The passage the finding was about; empty without the permission to read articles.',
  })
  sourceQuote?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'What the finding said; empty without the permission to read articles.',
  })
  sourceMessage?: string | null;

  @Field(() => EditorialAgentRuleUser, {
    nullable: true,
    description: 'Who added it, or started the pass that found it.',
  })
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

@ObjectType({
  description:
    'The editorial assistant: what its specialist assistants share, and the assistants themselves.',
})
export class EditorialAgent {
  @Field({ description: 'The id of the editorial assistant.' })
  id!: string;

  @Field({ description: 'When its prompt or integration was last changed.' })
  modifiedAt!: Date;

  @Field({ description: 'What it is called.' })
  name!: string;

  @Field({ description: 'Shared by every specialist assistant.' })
  prompt!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'The AI integration that answers; empty = the first configured one.',
  })
  providerId?: string | null;

  @Field(() => [EditorialSubAgent], {
    description:
      'The specialist assistants in their order, those switched off included.',
  })
  subAgents!: EditorialSubAgent[];

  @Field(() => [EditorialAgentRule], {
    description: 'Oldest first, the order they are sent to the model in.',
  })
  rules!: EditorialAgentRule[];
}

@ObjectType({
  description: 'An AI integration that can answer the editorial assistant.',
})
export class EditorialAgentProvider {
  @Field({ description: 'The id to pass as `providerId`.' })
  id!: string;

  @Field({ description: 'What the integration is called.' })
  name!: string;

  @Field(() => AIProviderType, { description: 'Which AI service it is.' })
  type!: AIProviderType;

  @Field(() => String, {
    nullable: true,
    description:
      'The model that answers; empty = the default of the service, if it has one.',
  })
  model?: string | null;

  @Field({ description: 'Whether its API key, model and url are complete.' })
  configured!: boolean;
}

@ArgsType()
export class UpdateEditorialAgentInput {
  @Field(() => String, {
    nullable: true,
    description:
      'The prompt every specialist assistant shares; replaces the whole text. Left out, it stays as it is.',
  })
  prompt?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The id of the AI integration that answers, see `editorialAgentProviders`. Left out, it stays as it is; null takes the first configured one.',
  })
  providerId?: string | null;
}

@ArgsType()
export class CreateEditorialAgentRuleInput {
  @Field({
    description:
      'The rule as a general instruction, at most 1000 characters long.',
  })
  text!: string;

  @Field(() => String, {
    nullable: true,
    description: 'The finding the rule comes from, kept with it as its origin.',
  })
  findingId?: string | null;
}

@ArgsType()
export class UpdateEditorialAgentRuleInput {
  @Field({ description: 'The id of the rule.' })
  id!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Replaces the whole rule, at most 1000 characters long. Left out, it stays as it is.',
  })
  text?: string | null;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'Whether the assistants follow the rule. Left out, it stays as it is; a suggested rule is switched on.',
  })
  active?: boolean | null;
}

@ArgsType()
export class CreateEditorialSubAgentInput {
  @Field({ description: 'What the newsroom calls the assistant.' })
  name!: string;

  @Field(() => String, {
    nullable: true,
    description: 'What it looks at, in a sentence for the newsroom.',
  })
  description?: string | null;

  @Field({
    description:
      'What it checks and how, as an instruction to the AI. The shared prompt of `editorialAgent` comes before it.',
  })
  prompt!: string;

  @Field({ description: 'Whether it takes part in the next reviews.' })
  active!: boolean;
}

@ArgsType()
export class UpdateEditorialSubAgentInput {
  @Field({ description: 'The id of the specialist assistant.' })
  id!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'What the newsroom calls the assistant. Left out, it stays as it is.',
  })
  name?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'What it looks at, in a sentence for the newsroom. Left out, it stays as it is; null removes it.',
  })
  description?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'What it checks and how; replaces the whole instruction. Left out, it stays as it is.',
  })
  prompt?: string | null;

  @Field(() => Boolean, {
    nullable: true,
    description:
      'Whether it takes part in the next reviews. Left out, it stays as it is.',
  })
  active?: boolean | null;
}

@ObjectType({
  description: 'One comment of an assistant on a passage or on the whole text.',
})
export class EditorialAgentFinding {
  @Field({ description: 'The id of the finding.' })
  id!: string;

  @Field(() => EditorialAgentFindingSeverity, {
    description: 'How serious it is.',
  })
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

  @Field(() => String, {
    nullable: true,
    description:
      'The passage it is about, copied from the reviewed version; may have changed since. Empty = no single passage.',
  })
  quote?: string | null;

  @Field({ description: 'What the assistant noticed and why.' })
  message!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'Advice on what to change. Not a text to insert: that is `replacement`, or `draftEditorialAgentChange` turns the advice into edits.',
  })
  suggestion?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The wording that can take the place of the quote as it is; empty when the fix needs a person.',
  })
  replacement?: string | null;

  @Field(() => Date, {
    nullable: true,
    description: 'When it was ticked off; empty = open.',
  })
  resolvedAt?: Date | null;
}

@ObjectType({
  description: 'The part of one specialist assistant in a review.',
})
export class EditorialSubAgentRun {
  @Field({ description: 'The id of this part of the review.' })
  id!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'The id of the specialist assistant; empty = it was deleted since.',
  })
  subAgentId?: string | null;

  @Field({ description: 'What the assistant was called at the time.' })
  name!: string;

  @Field(() => EditorialAgentRunStatus, {
    description: 'How far this assistant is.',
  })
  status!: EditorialAgentRunStatus;

  @Field(() => Date, {
    nullable: true,
    description: 'When it was done; empty = it is still reading.',
  })
  finishedAt?: Date | null;

  @Field(() => String, {
    nullable: true,
    description: 'What it makes of the text as a whole.',
  })
  summary?: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'Why it could not finish.',
  })
  error?: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'The model that answered.',
  })
  model?: string | null;

  @Field(() => [EditorialAgentFinding], {
    description: 'What it found, the most relevant first.',
  })
  findings!: EditorialAgentFinding[];
}

@ObjectType({
  description: 'One review of an article by all active specialist assistants.',
})
export class EditorialAgentRun {
  @Field({ description: 'The id of the review.' })
  id!: string;

  @Field({ description: 'When it was started.' })
  createdAt!: Date;

  @Field(() => Date, {
    nullable: true,
    description: 'When it was done; empty = it is still running.',
  })
  finishedAt?: Date | null;

  @Field(() => EditorialAgentRunStatus, {
    description:
      'How far the review is. The findings are complete once it is no longer RUNNING.',
  })
  status!: EditorialAgentRunStatus;

  @Field({ description: 'The id of the reviewed article.' })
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

  @Field(() => [EditorialSubAgentRun], {
    description: 'One part per specialist assistant, with its findings.',
  })
  subAgentRuns!: EditorialSubAgentRun[];
}

@ObjectType({
  description: 'One replacement in the text.',
})
export class EditorialAgentEdit {
  @Field(() => Int, {
    description: 'Position in the list of blocks that was sent along.',
  })
  block!: number;

  @Field({ description: 'The passage to replace, word for word.' })
  original!: string;

  @Field({ description: 'What takes its place, word for word.' })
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
  @Field({ description: 'The id of the review.' })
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
