import {
  ArgsType,
  Field,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { EditorialHouseRuleRunStatus } from '@prisma/client';

registerEnumType(EditorialHouseRuleRunStatus, {
  name: 'EditorialHouseRuleRunStatus',
  description: 'How far a pass over the published articles is.',
  valuesMap: {
    RUNNING: { description: 'It is still reading.' },
    COMPLETED: { description: 'Done; what it found is suggested as rules.' },
    FAILED: { description: 'It broke off and can be continued.' },
    STOPPED: { description: 'A person stopped it; it can be continued.' },
  },
});

@ObjectType({
  description: 'One pass over the published articles that looks for rules.',
})
export class EditorialHouseRuleRun {
  @Field({ description: 'The id of the pass.' })
  id!: string;

  @Field({ description: 'When it was started.' })
  createdAt!: Date;

  @Field(() => Date, {
    nullable: true,
    description: 'When it ended; empty = it is still reading.',
  })
  finishedAt?: Date | null;

  @Field(() => EditorialHouseRuleRunStatus, {
    description:
      'A pass that failed or was stopped can be continued; what was read is kept.',
  })
  status!: EditorialHouseRuleRunStatus;

  @Field(() => String, {
    nullable: true,
    description: 'Why it broke off.',
  })
  error?: string | null;

  @Field(() => String, {
    nullable: true,
    description: 'The model that read the articles.',
  })
  model?: string | null;

  @Field(() => Int, { description: 'How many articles it reads.' })
  articleCount!: number;

  @Field(() => Int, { description: 'Articles it is done with.' })
  processedArticles!: number;

  @Field(() => Int, {
    description:
      'Those of them the model gave no usable answer for; they count for nothing.',
  })
  skippedArticles!: number;
}

@ObjectType({
  description:
    'The assistant that reads the published articles once and suggests the rules the medium follows.',
})
export class EditorialHouseRules {
  @Field({ description: 'The id of the assistant.' })
  id!: string;

  @Field({ description: 'What it is called.' })
  name!: string;

  @Field({
    description:
      'What it looks for in the articles, as an instruction to the AI.',
  })
  prompt!: string;

  @Field(() => String, {
    nullable: true,
    description:
      'The AI integration that reads; empty = the first configured one.',
  })
  providerId?: string | null;
}

@ObjectType({ description: 'What a pass will roughly take.' })
export class EditorialHouseRuleEstimate {
  @Field(() => Int, {
    description:
      'All own articles, or a balanced selection of the recent ones if there are many.',
  })
  articleCount!: number;

  @Field(() => Int, { description: 'All own published articles.' })
  publishedCount!: number;

  @Field(() => Date, {
    nullable: true,
    description: 'When the oldest article that is read was published.',
  })
  since?: Date | null;

  @Field(() => Int, { description: 'How many requests go to the AI.' })
  requestCount!: number;

  @Field(() => Int, { description: 'Extrapolated from a few of them.' })
  inputTokens!: number;
}

@ArgsType()
export class UpdateEditorialHouseRulesInput {
  @Field(() => String, {
    nullable: true,
    description:
      'What to look for in the articles; replaces the whole prompt. Left out, it stays as it is.',
  })
  prompt?: string | null;

  @Field(() => String, {
    nullable: true,
    description:
      'The id of the AI integration that reads, see `editorialAgentProviders`. Left out, it stays as it is; null takes the first configured one.',
  })
  providerId?: string | null;
}
