import { ForbiddenException } from '@nestjs/common';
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
  CanGetArticle,
  CanGetEditorialAgent,
  CanRunEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import {
  hasPermission,
  Permissions,
  permissionsOf,
} from '@wepublish/permissions/api';

import { AiChatService } from '../chat/ai-chat.service';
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
  EditorialSubAgent,
  UpdateEditorialAgentInput,
  UpdateEditorialAgentRuleInput,
  UpdateEditorialSubAgentInput,
} from './editorial-agent.model';
import { EditorialAgentService } from './editorial-agent.service';
import { EditorialAgentRunService } from './editorial-agent-run.service';

const assertCanReadArticles = (session: AuthSession) => {
  if (!hasPermission(CanGetArticle, permissionsOf(session))) {
    throw new ForbiddenException(
      'Reviewing an article needs the permission to read articles.'
    );
  }
};

@Resolver(() => EditorialAgent)
export class EditorialAgentResolver {
  constructor(
    private agents: EditorialAgentService,
    private chat: AiChatService
  ) {}

  @Permissions(CanGetEditorialAgent, CanUpdateEditorialAgent)
  @Query(() => EditorialAgent, {
    description:
      'The editorial agent with its sub-agents, one per aspect of a review.',
  })
  editorialAgent() {
    return this.agents.getAgent();
  }

  @Permissions(CanGetEditorialAgent, CanUpdateEditorialAgent)
  @Query(() => [EditorialAgentProvider], {
    description: 'The AI integrations the editorial agent can answer with.',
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
    description: 'Adds a sub-agent that reviews one more aspect.',
  })
  createEditorialSubAgent(@Args() input: CreateEditorialSubAgentInput) {
    return this.agents.createSubAgent(input);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialSubAgent, {
    description: 'Updates a sub-agent.',
  })
  updateEditorialSubAgent(
    @Args() { id, ...input }: UpdateEditorialSubAgentInput
  ) {
    return this.agents.updateSubAgent(id, input);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialSubAgent, {
    description: 'Deletes a sub-agent. Earlier reviews keep its findings.',
  })
  deleteEditorialSubAgent(@Args('id') id: string) {
    return this.agents.deleteSubAgent(id);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialAgentRule, {
    description:
      'Adds a rule that every sub-agent follows from the next review on. With a finding, the rule keeps it as its origin.',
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
    description: 'The prompt a shipped sub-agent came with.',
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
