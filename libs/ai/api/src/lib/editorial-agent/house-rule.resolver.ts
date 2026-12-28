import { Args, Mutation, Query, ResolveField, Resolver } from '@nestjs/graphql';
import {
  actorOf,
  AuthSession,
  CurrentUser,
} from '@wepublish/authentication/api';
import {
  CanGetEditorialAgent,
  CanUpdateEditorialAgent,
} from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';

import { assertCanReadArticles } from './article-access';
import { EditorialAgentService } from './editorial-agent.service';
import {
  EditorialHouseRuleEstimate,
  EditorialHouseRuleRun,
  EditorialHouseRules,
  UpdateEditorialHouseRulesInput,
} from './house-rule.model';
import { HouseRuleRunService } from './house-rule-run.service';
import { DEFAULT_HOUSE_RULE_AGENT } from './house-rules';

@Resolver(() => EditorialHouseRules)
export class HouseRuleResolver {
  constructor(
    private agents: EditorialAgentService,
    private runs: HouseRuleRunService
  ) {}

  @Permissions(CanGetEditorialAgent, CanUpdateEditorialAgent)
  @Query(() => EditorialHouseRules, {
    description:
      'The assistant that finds the house rules. What it finds is among the rules of `editorialAgent`, as proposed.',
  })
  editorialHouseRules() {
    return this.agents.getHouseRuleAgent();
  }

  @Permissions(CanUpdateEditorialAgent)
  @Query(() => EditorialHouseRuleEstimate, {
    description:
      'Which articles a pass reads and what that will take. Asks no AI.',
  })
  editorialHouseRuleEstimate() {
    return this.runs.estimate();
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialHouseRules, {
    description:
      'Updates the prompt and the AI integration of the assistant that finds the house rules. What is left out stays as it is.',
  })
  updateEditorialHouseRules(@Args() input: UpdateEditorialHouseRulesInput) {
    return this.agents.updateHouseRuleAgent(input);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialHouseRuleRun, {
    description:
      'Starts reading a selection of the published articles in the background and returns right away. This costs money: tell the person first what `editorialHouseRuleEstimate` says and wait for a yes. `latestRun` of `editorialHouseRules` says how far it is; once it is COMPLETED, the suggestions are among the `rules` of `editorialAgent`. Returns the running pass if there is one.',
  })
  async startEditorialHouseRuleRun(@CurrentUser() session: AuthSession) {
    assertCanReadArticles(session);

    return this.runs.start(actorOf(session));
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialHouseRuleRun, {
    description: 'Stops reading. What was read is kept.',
  })
  stopEditorialHouseRuleRun(
    @Args('id', { description: 'The id of the running pass.' }) id: string
  ) {
    return this.runs.stop(id);
  }

  @Permissions(CanUpdateEditorialAgent)
  @Mutation(() => EditorialHouseRuleRun, {
    description:
      'Goes on where a pass broke off, without reading anything twice.',
  })
  async resumeEditorialHouseRuleRun(
    @Args('id', { description: 'The id of a pass that failed or was stopped.' })
    id: string,
    @CurrentUser() session: AuthSession
  ) {
    assertCanReadArticles(session);

    return this.runs.resume(id);
  }

  @ResolveField(() => String, {
    description: 'The prompt the assistant ships with.',
  })
  defaultPrompt() {
    return DEFAULT_HOUSE_RULE_AGENT.prompt;
  }

  @ResolveField(() => EditorialHouseRuleRun, {
    nullable: true,
    description: 'The latest pass; empty = the articles were never read.',
  })
  latestRun() {
    return this.runs.latest();
  }
}
