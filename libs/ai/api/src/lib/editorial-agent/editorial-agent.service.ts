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
import {
  DEFAULT_EDITORIAL_AGENT,
  DEFAULT_EDITORIAL_AGENT_KEY,
  DEFAULT_SUB_AGENTS,
} from './default-agents';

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

export type UpdateEditorialAgentRule = {
  text: string;
  active: boolean;
};

export const MAX_RULE_LENGTH = 1000;

export type EditorialAgentInput = {
  prompt: string;
  providerId?: string | null;
};

export type EditorialSubAgentInput = {
  name: string;
  description?: string | null;
  prompt: string;
  active: boolean;
  usePreviousPublications: boolean;
};

const UNIQUE_VIOLATION = 'P2002';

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

const subAgentData = (input: EditorialSubAgentInput) => ({
  name: required(input.name, 'A sub-agent needs a name.'),
  description: input.description?.trim() || null,
  prompt: required(input.prompt, 'A sub-agent needs a prompt.'),
  active: input.active,
  usePreviousPublications: input.usePreviousPublications,
});

@Injectable()
export class EditorialAgentService {
  constructor(private prisma: PrismaClient) {}

  async getAgent(): Promise<EditorialAgentWithSubAgents> {
    return (await this.findAgent()) ?? this.createDefaultAgent();
  }

  async updateAgent({
    prompt,
    providerId,
  }: EditorialAgentInput): Promise<EditorialAgentWithSubAgents> {
    const data = {
      prompt: required(prompt, 'The editorial agent needs a prompt.'),
      providerId: providerId || null,
    };

    if (data.providerId) {
      await this.assertChatProvider(data.providerId);
    }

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
    input: EditorialSubAgentInput
  ): Promise<EditorialSubAgent> {
    const data = subAgentData(input);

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
    { text, active }: UpdateEditorialAgentRule,
    actor: EditorialAgentActor
  ): Promise<EditorialAgentRuleWithPeople> {
    const data = { text: ruleText(text), active };

    await this.findRule(id);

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

  private async createDefaultAgent(): Promise<EditorialAgentWithSubAgents> {
    try {
      return await this.prisma.editorialAgent.create({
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
      });
    } catch (error) {
      const existing =
        (error as { code?: string } | null)?.code === UNIQUE_VIOLATION ?
          await this.findAgent()
        : null;

      if (!existing) {
        throw error;
      }

      return existing;
    }
  }

  private async findSubAgent(id: string): Promise<EditorialSubAgent> {
    const agent = await this.getAgent();
    const subAgent = await this.prisma.editorialSubAgent.findFirst({
      where: { id, agentId: agent.id },
    });

    if (!subAgent) {
      throw new NotFoundException(`Sub-agent with id ${id} not found`);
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
