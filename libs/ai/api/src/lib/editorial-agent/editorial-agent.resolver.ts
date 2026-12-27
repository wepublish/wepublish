import {
  Args,
  Int,
  Mutation,
  Parent,
  Query,
  ResolveField,
  Resolver,
} from '@nestjs/graphql';
import {
  actorOf,
  AuthSession,
  CurrentUser,
} from '@wepublish/authentication/api';
import {
  CanGetEditorialAgent,
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';

import { AiChatService } from '../chat/ai-chat.service';
import { assertCanReadArticles } from './article-access';
import {
  DEFAULT_EDITORIAL_AGENT,
  defaultSubAgentPrompt,
} from './default-agents';
import {
  CreateEditorialAgentRuleInput,
  CreateEditorialSubAgentInput,
  EditorialAgent,
  EditorialAgentChange,
  EditorialAgentFinding,
  EditorialAgentProvider,
  EditorialAgentRule,
  EditorialAgentRun,
  EditorialAgentRunPlacement,
  EditorialSubAgent,
  UpdateEditorialAgentInput,
  UpdateEditorialAgentRuleInput,
  UpdateEditorialSubAgentInput,
} from './editorial-agent.model';
import { EditorialAgentService } from './editorial-agent.service';
import { EditorialAgentRunService } from './editorial-agent-run.service';

@Resolver(() => EditorialAgent)
export class EditorialAgentResolver {
  constructor(
    private agents: EditorialAgentService,
    private chat: AiChatService
  ) {}

  @Permissions(CanGetEditorialAgent, CanUpdateEditorialAgent)
  @Query(() => EditorialAgent, {
    description:
      'The editorial assistant with its specialist assistants, one per aspect of a review.',
  })
  editorialAgent() {
    return this.agents.getAgent();
  }

  @Permissions(CanGetEditorialAgent, CanUpdateEditorialAgent)
  @Query(() => [EditorialAgentProvider], {
    description: 'The AI integrations the editorial assistant can answer with.',
  })
  editorialAgentProviders() {
    return this.chat.providers();
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialAgent, {
    description: 'Updates the shared prompt and the AI integration.',
  })
  updateEditorialAgent(@Args() input: UpdateEditorialAgentInput) {
    return this.agents.updateAgent(input);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialSubAgent, {
    description: 'Adds a specialist assistant that reviews one more aspect.',
  })
  createEditorialSubAgent(@Args() input: CreateEditorialSubAgentInput) {
    return this.agents.createSubAgent(input);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialSubAgent, {
    description: 'Updates a specialist assistant.',
  })
  updateEditorialSubAgent(
    @Args() { id, ...input }: UpdateEditorialSubAgentInput
  ) {
    return this.agents.updateSubAgent(id, input);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialSubAgent, {
    description:
      'Deletes a specialist assistant. Earlier reviews keep its findings.',
  })
  deleteEditorialSubAgent(@Args('id') id: string) {
    return this.agents.deleteSubAgent(id);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialAgentRule, {
    description:
      'Adds a rule that every specialist assistant follows from the next review on. With a finding, the rule keeps it as its origin.',
  })
  async createEditorialAgentRule(
    @Args() input: CreateEditorialAgentRuleInput,
    @CurrentUser() session: AuthSession
  ) {
    if (input.findingId) {
      assertCanReadArticles(session);
    }

    return this.agents.createRule(input, actorOf(session));
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialAgentRule, {
    description: 'Changes the text of a rule or switches it on or off.',
  })
  updateEditorialAgentRule(
    @Args() { id, ...input }: UpdateEditorialAgentRuleInput,
    @CurrentUser() session: AuthSession
  ) {
    return this.agents.updateRule(id, input, actorOf(session));
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialAgentRule, {
    description: 'Deletes a rule; the next review no longer follows it.',
  })
  deleteEditorialAgentRule(@Args('id') id: string) {
    return this.agents.deleteRule(id);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => [EditorialAgentRule], {
    description:
      'Takes suggested rules over, or declines them. Declined rules stay, switched off, and are not suggested again.',
  })
  decideEditorialAgentRules(
    @Args('ids', { type: () => [String] }) ids: string[],
    @Args('accept') accept: boolean,
    @CurrentUser() session: AuthSession
  ) {
    return this.agents.decideRules(ids, accept, actorOf(session));
  }

  @ResolveField(() => String, {
    description: 'The prompt the agent ships with.',
  })
  defaultPrompt() {
    return DEFAULT_EDITORIAL_AGENT.prompt;
  }
}

@Resolver(() => EditorialSubAgent)
export class EditorialSubAgentResolver {
  @ResolveField(() => String, {
    nullable: true,
    description: 'The prompt a shipped specialist assistant came with.',
  })
  defaultPrompt(@Parent() { key }: Pick<EditorialSubAgent, 'key'>) {
    return defaultSubAgentPrompt(key);
  }
}

@Resolver(() => EditorialAgentRun)
export class EditorialAgentRunResolver {
  constructor(private runs: EditorialAgentRunService) {}

  @Permissions(CanRunEditorialAgent)
  @Mutation(() => EditorialAgentRun, {
    description:
      'Starts a review of the article in the background and returns it right away. Returns the running review if there is one.',
  })
  async startEditorialAgentRun(
    @Args('articleId') articleId: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.start(articleId, actorOf(session));
  }

  @Permissions(CanRunEditorialAgent)
  @Mutation(() => EditorialAgentRun, {
    description:
      'Stops a running review. What the assistants found until then stays.',
  })
  async stopEditorialAgentRun(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.stop(id);
  }

  @Permissions(CanRunEditorialAgent)
  @Query(() => EditorialAgentRun, {
    nullable: true,
    description: 'A review with the findings it has so far.',
  })
  async editorialAgentRun(
    @Args('id') id: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.findRun(id);
  }

  @Permissions(CanRunEditorialAgent)
  @Query(() => EditorialAgentRun, {
    nullable: true,
    description: 'The latest review of an article.',
  })
  async latestEditorialAgentRun(
    @Args('articleId') articleId: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.latestRun(articleId);
  }

  @Permissions(CanRunEditorialAgent)
  @Query(() => [EditorialAgentRun], {
    description:
      'The latest review of each of these articles, for at most 100 of them. Articles that were never reviewed are left out.',
  })
  async latestEditorialAgentRuns(
    @Args('articleIds', { type: () => [String] }) articleIds: string[],
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.latestRuns(articleIds);
  }

  @Permissions(CanRunEditorialAgent)
  @Query(() => EditorialAgentRunPlacement, {
    description:
      'Where the blocks and findings of a review are in another version of the article.',
  })
  async editorialAgentRunPlacement(
    @Args('runId') runId: string,
    @Args('revisionId') revisionId: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.placement(runId, revisionId);
  }

  @Permissions(CanRunEditorialAgent)
  @Mutation(() => EditorialAgentFinding, {
    description: 'Ticks a finding off, or opens it again.',
  })
  async resolveEditorialAgentFinding(
    @Args('id') id: string,
    @Args('resolved') resolved: boolean,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.resolveFinding(id, resolved);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => String, {
    description:
      'Lets the AI word a finding as a general rule. Stores nothing; `createEditorialAgentRule` does once a person agrees.',
  })
  async draftEditorialAgentRule(
    @Args('findingId') findingId: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.draftRule(findingId);
  }

  @Permissions(CanRunEditorialAgent)
  @Mutation(() => EditorialAgentChange, {
    description:
      'Lets the AI turn the suggestion of a finding into edits of the text as it is on screen. Changes nothing itself.',
  })
  async draftEditorialAgentChange(
    @Args('findingId') findingId: string,
    @Args('blocks', {
      type: () => [String],
      description:
        'The current text of every block in order, unsaved changes included.',
    })
    blocks: string[],
    @Args('block', {
      type: () => Int,
      nullable: true,
      description:
        'Where in `blocks` the finding belongs now; empty = unknown or the whole text.',
    })
    block: number | null,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.draftChange(findingId, blocks, block);
  }
}
