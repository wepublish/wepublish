import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EditorialAgent,
  EditorialAgentRule,
  EditorialSubAgent,
  PrismaClient,
} from '@prisma/client';

import { CHAT_PROVIDER_TYPES } from '../chat/ai-chat.model';
import { createOnce } from './create-once';
import {
  DEFAULT_EDITORIAL_AGENT,
  DEFAULT_EDITORIAL_AGENT_KEY,
  DEFAULT_SUB_AGENTS,
} from './default-agents';
import { DEFAULT_HOUSE_RULE_AGENT, HOUSE_RULE_AGENT_KEY } from './house-rules';

type RulePerson = { id: string; name: string; firstName: string | null };
type RuleApiToken = { id: string; name: string };

export type EditorialAgentRuleWithPeople = EditorialAgentRule & {
  createdBy: RulePerson | null;
  createdByApiToken: RuleApiToken | null;
  modifiedBy: RulePerson | null;
  modifiedByApiToken: RuleApiToken | null;
};

export type EditorialAgentWithSubAgents = EditorialAgent & {
  subAgents: EditorialSubAgent[];
  rules: EditorialAgentRuleWithPeople[];
};

export type EditorialAgentActor = {
  userId: string;
  apiTokenId: string | null;
};

export type CreateEditorialAgentRule = {
  text: string;
  findingId?: string | null;
};

/** What is left out of a patch stays as it is. */
type Patch<T> = { [K in keyof T]?: T[K] | null };

export type EditorialAgentRulePatch = Patch<{ text: string; active: boolean }>;

export const MAX_RULE_LENGTH = 1000;

export type EditorialAgentPatch = Patch<{ prompt: string; providerId: string }>;

export type EditorialSubAgentInput = {
  name: string;
  description?: string | null;
  prompt: string;
  active: boolean;
};

export type EditorialSubAgentPatch = Patch<EditorialSubAgentInput>;

const PERSON = { select: { id: true, name: true, firstName: true } };
const API_TOKEN = { select: { id: true, name: true } };

const withPeople = {
  createdBy: PERSON,
  createdByApiToken: API_TOKEN,
  modifiedBy: PERSON,
  modifiedByApiToken: API_TOKEN,
};

const withSubAgents = {
  subAgents: {
    orderBy: [{ position: 'asc' as const }, { createdAt: 'asc' as const }],
  },
  rules: { orderBy: { createdAt: 'asc' as const }, include: withPeople },
};

const required = (value: string, message: string): string => {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new BadRequestException(message);
  }

  return trimmed;
};

const ruleText = (value: string): string => {
  const text = required(value, 'A rule needs a text.');

  if (text.length > MAX_RULE_LENGTH) {
    throw new BadRequestException(
      `A rule can be at most ${MAX_RULE_LENGTH} characters long.`
    );
  }

  return text;
};

const subAgentName = (value: string) =>
  required(value, 'An assistant needs a name.');

const subAgentPrompt = (value: string) =>
  required(value, 'An assistant needs a prompt.');

const subAgentData = (input: EditorialSubAgentInput) => ({
  name: subAgentName(input.name),
  description: input.description?.trim() || null,
  prompt: subAgentPrompt(input.prompt),
  active: input.active,
});

@Injectable()
export class EditorialAgentService {
  constructor(private prisma: PrismaClient) {}

  async getAgent(): Promise<EditorialAgentWithSubAgents> {
    return (await this.findAgent()) ?? this.createDefaultAgent();
  }

  async getHouseRuleAgent(): Promise<EditorialAgent> {
    const find = () =>
      this.prisma.editorialAgent.findUnique({
        where: { key: HOUSE_RULE_AGENT_KEY },
      });

    const existing = await find();

    if (existing) {
      return existing;
    }

    const { value } = await createOnce(
      () =>
        this.prisma.editorialAgent.create({
          data: { key: HOUSE_RULE_AGENT_KEY, ...DEFAULT_HOUSE_RULE_AGENT },
        }),
      find
    );

    return value;
  }

  async updateHouseRuleAgent(
    input: EditorialAgentPatch
  ): Promise<EditorialAgent> {
    const data = await this.agentData(input);
    const { id } = await this.getHouseRuleAgent();

    return this.prisma.editorialAgent.update({ where: { id }, data });
  }

  async updateAgent(
    input: EditorialAgentPatch
  ): Promise<EditorialAgentWithSubAgents> {
    const data = await this.agentData(input);
    const agent = await this.getAgent();

    return this.prisma.editorialAgent.update({
      where: { id: agent.id },
      data,
      include: withSubAgents,
    });
  }

  async createSubAgent(
    input: EditorialSubAgentInput
  ): Promise<EditorialSubAgent> {
    const data = subAgentData(input);
    const agent = await this.getAgent();
    const last = await this.prisma.editorialSubAgent.aggregate({
      where: { agentId: agent.id },
      _max: { position: true },
    });

    return this.prisma.editorialSubAgent.create({
      data: {
        agentId: agent.id,
        key: null,
        ...data,
        position: (last._max.position ?? -1) + 1,
      },
    });
  }

  async updateSubAgent(
    id: string,
    { name, description, prompt, active }: EditorialSubAgentPatch
  ): Promise<EditorialSubAgent> {
    const data = {
      name: name == null ? undefined : subAgentName(name),
      description:
        description === undefined ? undefined : description?.trim() || null,
      prompt: prompt == null ? undefined : subAgentPrompt(prompt),
      active: active ?? undefined,
    };

    await this.findSubAgent(id);

    return this.prisma.editorialSubAgent.update({ where: { id }, data });
  }

  async deleteSubAgent(id: string): Promise<EditorialSubAgent> {
    await this.findSubAgent(id);

    return this.prisma.editorialSubAgent.delete({ where: { id } });
  }

  async createRule(
    { text, findingId }: CreateEditorialAgentRule,
    actor: EditorialAgentActor
  ): Promise<EditorialAgentRuleWithPeople> {
    const data = { text: ruleText(text) };
    const source = findingId ? await this.ruleSource(findingId) : {};
    const agent = await this.getAgent();

    return this.prisma.editorialAgentRule.create({
      data: {
        agentId: agent.id,
        ...data,
        ...source,
        createdByUserId: actor.userId,
        createdByApiTokenId: actor.apiTokenId,
      },
      include: withPeople,
    });
  }

  async updateRule(
    id: string,
    { text, active }: EditorialAgentRulePatch,
    actor: EditorialAgentActor
  ): Promise<EditorialAgentRuleWithPeople> {
    const newText = text == null ? undefined : ruleText(text);
    const rule = await this.findRule(id);
    // Saving a suggested rule decides on it.
    const data = {
      text: newText,
      active: active ?? (rule.proposed ? true : undefined),
      proposed: false,
    };

    return this.prisma.editorialAgentRule.update({
      where: { id },
      data: {
        ...data,
        modifiedByUserId: actor.userId,
        modifiedByApiTokenId: actor.apiTokenId,
      },
      include: withPeople,
    });
  }

  /** A declined rule stays, switched off, so it is not suggested again. */
  async decideRules(
    ids: string[],
    accept: boolean,
    actor: EditorialAgentActor
  ): Promise<EditorialAgentRuleWithPeople[]> {
    const { id: agentId } = await this.getAgent();

    await this.prisma.editorialAgentRule.updateMany({
      where: { id: { in: ids }, agentId, proposed: true },
      data: {
        active: accept,
        proposed: false,
        modifiedByUserId: actor.userId,
        modifiedByApiTokenId: actor.apiTokenId,
      },
    });

    return this.prisma.editorialAgentRule.findMany({
      where: { id: { in: ids }, agentId },
      orderBy: { createdAt: 'asc' },
      include: withPeople,
    });
  }

  async deleteRule(id: string): Promise<EditorialAgentRuleWithPeople> {
    await this.findRule(id);

    return this.prisma.editorialAgentRule.delete({
      where: { id },
      include: withPeople,
    });
  }

  private findAgent() {
    return this.prisma.editorialAgent.findUnique({
      where: { key: DEFAULT_EDITORIAL_AGENT_KEY },
      include: withSubAgents,
    });
  }

  private async agentData({ prompt, providerId }: EditorialAgentPatch) {
    const data = {
      prompt:
        prompt == null ? undefined : (
          required(prompt, 'The editorial assistant needs a prompt.')
        ),
      providerId: providerId === undefined ? undefined : providerId || null,
    };

    if (data.providerId) {
      await this.assertChatProvider(data.providerId);
    }

    return data;
  }

  private async createDefaultAgent(): Promise<EditorialAgentWithSubAgents> {
    const { value } = await createOnce(
      () =>
        this.prisma.editorialAgent.create({
          data: {
            key: DEFAULT_EDITORIAL_AGENT_KEY,
            ...DEFAULT_EDITORIAL_AGENT,
            subAgents: {
              create: DEFAULT_SUB_AGENTS.map((subAgent, position) => ({
                ...subAgent,
                position,
              })),
            },
          },
          include: withSubAgents,
        }),
      () => this.findAgent()
    );

    return value;
  }

  private async findSubAgent(id: string): Promise<EditorialSubAgent> {
    const agent = await this.getAgent();
    const subAgent = await this.prisma.editorialSubAgent.findFirst({
      where: { id, agentId: agent.id },
    });

    if (!subAgent) {
      throw new NotFoundException(`Assistant with id ${id} not found`);
    }

    return subAgent;
  }

  private async findRule(id: string): Promise<EditorialAgentRule> {
    const agent = await this.getAgent();
    const rule = await this.prisma.editorialAgentRule.findFirst({
      where: { id, agentId: agent.id },
    });

    if (!rule) {
      throw new NotFoundException(`Rule with id ${id} not found`);
    }

    return rule;
  }

  private async ruleSource(findingId: string) {
    const finding = await this.prisma.editorialAgentFinding.findUnique({
      where: { id: findingId },
      include: { subAgentRun: { select: { name: true } } },
    });

    if (!finding) {
      throw new NotFoundException(`Finding with id ${findingId} not found`);
    }

    return {
      sourceSubAgentName: finding.subAgentRun.name,
      sourceQuote: finding.quote,
      sourceMessage: finding.message,
    };
  }

  private async assertChatProvider(id: string) {
    const provider = await this.prisma.settingAIProvider.findUnique({
      where: { id },
    });

    if (!provider || !CHAT_PROVIDER_TYPES.includes(provider.type)) {
      throw new BadRequestException(
        `The AI integration "${id}" cannot be used for reviews.`
      );
    }
  }
}
