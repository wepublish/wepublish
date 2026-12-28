import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AIProviderType, PrismaClient } from '@prisma/client';
import { Mock } from 'vitest';

import { DEFAULT_EDITORIAL_AGENT, DEFAULT_SUB_AGENTS } from './default-agents';
import {
  EditorialAgentService,
  MAX_RULE_LENGTH,
} from './editorial-agent.service';
import { DEFAULT_HOUSE_RULE_AGENT } from './house-rules';

const subAgent = (overrides: Record<string, unknown> = {}) => ({
  id: 'sub-1',
  agentId: 'agent-1',
  key: 'spelling',
  name: 'Rechtschreibung',
  description: null,
  prompt: 'Prüfe die Rechtschreibung.',
  active: true,
  position: 0,
  ...overrides,
});

const agent = (overrides: Record<string, unknown> = {}) => ({
  id: 'agent-1',
  key: 'default',
  name: 'Redigier-Assistent',
  prompt: 'Du bist der Redigier-Assistent.',
  providerId: null,
  subAgents: [subAgent()],
  rules: [],
  ...overrides,
});

const rule = (overrides: Record<string, unknown> = {}) => ({
  id: 'rule-1',
  agentId: 'agent-1',
  text: '«Bund/BZ» nicht beanstanden.',
  active: true,
  sourceSubAgentName: null,
  sourceQuote: null,
  sourceMessage: null,
  createdByUserId: 'user-1',
  createdByApiTokenId: null,
  modifiedByUserId: null,
  modifiedByApiTokenId: null,
  ...overrides,
});

const person = { select: { id: true, name: true, firstName: true } };
const apiToken = { select: { id: true, name: true } };
const withPeople = {
  createdBy: person,
  createdByApiToken: apiToken,
  modifiedBy: person,
  modifiedByApiToken: apiToken,
};

describe('EditorialAgentService', () => {
  let service: EditorialAgentService;
  let prismaMock: {
    editorialAgent: { [m in keyof PrismaClient['editorialAgent']]?: Mock };
    editorialSubAgent: {
      [m in keyof PrismaClient['editorialSubAgent']]?: Mock;
    };
    settingAIProvider: {
      [m in keyof PrismaClient['settingAIProvider']]?: Mock;
    };
    editorialAgentRule: {
      [m in keyof PrismaClient['editorialAgentRule']]?: Mock;
    };
    editorialAgentFinding: {
      [m in keyof PrismaClient['editorialAgentFinding']]?: Mock;
    };
  };

  beforeEach(async () => {
    prismaMock = {
      editorialAgent: {
        findUnique: vi.fn().mockResolvedValue(agent()),
        create: vi.fn(),
        update: vi.fn(),
      },
      editorialSubAgent: {
        findFirst: vi.fn(),
        aggregate: vi.fn().mockResolvedValue({ _max: { position: 4 } }),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      settingAIProvider: {
        findUnique: vi.fn(),
      },
      editorialAgentRule: {
        findFirst: vi.fn(),
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      editorialAgentFinding: {
        findUnique: vi.fn(),
      },
    };

    const module = await Test.createTestingModule({
      providers: [
        EditorialAgentService,
        { provide: PrismaClient, useValue: prismaMock },
      ],
    }).compile();

    service = module.get(EditorialAgentService);
  });

  describe('getAgent', () => {
    it('returns the stored agent with its sub-agents in order', async () => {
      await expect(service.getAgent()).resolves.toEqual(agent());

      expect(prismaMock.editorialAgent.findUnique).toHaveBeenCalledWith({
        where: { key: 'default' },
        include: {
          subAgents: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
          rules: { orderBy: { createdAt: 'asc' }, include: withPeople },
        },
      });
      expect(prismaMock.editorialAgent.create).not.toHaveBeenCalled();
    });

    it('creates the agent with the shipped prompts the first time it is asked for', async () => {
      prismaMock.editorialAgent.findUnique?.mockResolvedValueOnce(null);
      prismaMock.editorialAgent.create?.mockResolvedValue(agent());

      await expect(service.getAgent()).resolves.toEqual(agent());

      expect(prismaMock.editorialAgent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            key: 'default',
            name: DEFAULT_EDITORIAL_AGENT.name,
            prompt: DEFAULT_EDITORIAL_AGENT.prompt,
            subAgents: {
              create: DEFAULT_SUB_AGENTS.map((defaults, position) => ({
                ...defaults,
                position,
              })),
            },
          }),
        })
      );
    });

    it('reads the agent again when another request created it first', async () => {
      prismaMock.editorialAgent.findUnique
        ?.mockResolvedValueOnce(null)
        .mockResolvedValueOnce(agent());
      prismaMock.editorialAgent.create?.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
      );

      await expect(service.getAgent()).resolves.toEqual(agent());
    });

    it('does not hide any other failure to create it', async () => {
      prismaMock.editorialAgent.findUnique?.mockResolvedValue(null);
      prismaMock.editorialAgent.create?.mockRejectedValue(new Error('down'));

      await expect(service.getAgent()).rejects.toThrow('down');
    });
  });

  describe('the house rules assistant', () => {
    const houseRuleAgent = {
      id: 'agent-2',
      key: 'house-rules',
      ...DEFAULT_HOUSE_RULE_AGENT,
      providerId: null,
    };

    it('is there from the first time it is asked for', async () => {
      prismaMock.editorialAgent.findUnique?.mockResolvedValue(null);
      prismaMock.editorialAgent.create?.mockResolvedValue(houseRuleAgent);

      await expect(service.getHouseRuleAgent()).resolves.toEqual(
        houseRuleAgent
      );

      expect(prismaMock.editorialAgent.findUnique).toHaveBeenCalledWith({
        where: { key: 'house-rules' },
      });
      expect(prismaMock.editorialAgent.create).toHaveBeenCalledWith({
        data: { key: 'house-rules', ...DEFAULT_HOUSE_RULE_AGENT },
      });
    });

    it('answers with an AI integration of its own', async () => {
      prismaMock.editorialAgent.findUnique?.mockResolvedValue(houseRuleAgent);
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue({
        id: 'cheap',
        type: AIProviderType.WE_ASSIST,
      });

      await service.updateHouseRuleAgent({
        prompt: ' Neu ',
        providerId: 'cheap',
      });

      expect(prismaMock.editorialAgent.update).toHaveBeenCalledWith({
        where: { id: 'agent-2' },
        data: { prompt: 'Neu', providerId: 'cheap' },
      });
    });
  });

  describe('updateAgent', () => {
    beforeEach(() => {
      prismaMock.editorialAgent.update?.mockImplementation(({ data }) =>
        Promise.resolve(agent(data))
      );
    });

    it('stores the prompt and the chosen integration', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue({
        id: 'claude',
        type: AIProviderType.ANTHROPIC,
      });

      await expect(
        service.updateAgent({ prompt: ' Neu ', providerId: 'claude' })
      ).resolves.toMatchObject({ prompt: 'Neu', providerId: 'claude' });

      expect(prismaMock.editorialAgent.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'agent-1' },
          data: { prompt: 'Neu', providerId: 'claude' },
        })
      );
    });

    it('falls back to the first configured integration when none is chosen', async () => {
      await service.updateAgent({ prompt: 'Neu', providerId: null });

      expect(prismaMock.settingAIProvider.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.editorialAgent.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { prompt: 'Neu', providerId: null } })
      );
    });

    it.each([
      [{ prompt: 'Neu' }, { prompt: 'Neu' }],
      [{ providerId: null }, { providerId: null }],
      [{ prompt: null }, {}],
    ])('keeps what is left out (%j)', async (input, data) => {
      await service.updateAgent(input);
      await service.updateHouseRuleAgent(input);

      expect(prismaMock.editorialAgent.update?.mock.calls).toEqual([
        [expect.objectContaining({ data })],
        [expect.objectContaining({ data })],
      ]);
    });

    it('refuses an empty prompt', async () => {
      await expect(
        service.updateAgent({ prompt: '   ', providerId: null })
      ).rejects.toThrow(BadRequestException);
    });

    it('refuses an integration that cannot chat', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue({
        id: 'v0',
        type: AIProviderType.V0,
      });

      await expect(
        service.updateAgent({ prompt: 'Neu', providerId: 'v0' })
      ).rejects.toThrow('The AI integration "v0" cannot be used for reviews.');
      expect(prismaMock.editorialAgent.update).not.toHaveBeenCalled();
    });

    it('refuses an integration that does not exist', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(null);

      await expect(
        service.updateAgent({ prompt: 'Neu', providerId: 'gone' })
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('sub-agents', () => {
    const input = {
      name: ' Hausstil ',
      description: ' ',
      prompt: ' Achte auf den Hausstil. ',
      active: true,
    };

    it('appends a new sub-agent to the agent', async () => {
      prismaMock.editorialSubAgent.create?.mockImplementation(({ data }) =>
        Promise.resolve(subAgent({ ...data, id: 'sub-2' }))
      );

      await expect(service.createSubAgent(input)).resolves.toMatchObject({
        id: 'sub-2',
        key: null,
      });

      expect(prismaMock.editorialSubAgent.aggregate).toHaveBeenCalledWith({
        where: { agentId: 'agent-1' },
        _max: { position: true },
      });
      expect(prismaMock.editorialSubAgent.create).toHaveBeenCalledWith({
        data: {
          agentId: 'agent-1',
          key: null,
          name: 'Hausstil',
          description: null,
          prompt: 'Achte auf den Hausstil.',
          active: true,
          position: 5,
        },
      });
    });

    it('refuses a sub-agent without a name or a prompt', async () => {
      await expect(
        service.createSubAgent({ ...input, name: ' ' })
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.createSubAgent({ ...input, prompt: '' })
      ).rejects.toThrow(BadRequestException);
      expect(prismaMock.editorialSubAgent.create).not.toHaveBeenCalled();
    });

    it('updates a sub-agent of the agent', async () => {
      prismaMock.editorialSubAgent.findFirst?.mockResolvedValue(subAgent());
      prismaMock.editorialSubAgent.update?.mockImplementation(({ data }) =>
        Promise.resolve(subAgent(data))
      );

      await expect(
        service.updateSubAgent('sub-1', { ...input, active: false })
      ).resolves.toMatchObject({ name: 'Hausstil', active: false });

      expect(prismaMock.editorialSubAgent.findFirst).toHaveBeenCalledWith({
        where: { id: 'sub-1', agentId: 'agent-1' },
      });
      expect(prismaMock.editorialSubAgent.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data: {
          name: 'Hausstil',
          description: null,
          prompt: 'Achte auf den Hausstil.',
          active: false,
        },
      });
    });

    it.each([
      [{ active: false }, { active: false }],
      [{ name: ' Neu ' }, { name: 'Neu' }],
      [{ description: null }, { description: null }],
      [{ name: null, prompt: null, active: null }, {}],
    ])('keeps what is left out (%j)', async (patch, data) => {
      prismaMock.editorialSubAgent.findFirst?.mockResolvedValue(subAgent());

      await service.updateSubAgent('sub-1', patch);

      expect(prismaMock.editorialSubAgent.update).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
        data,
      });
    });

    it('does not empty the name or the prompt of a sub-agent', async () => {
      prismaMock.editorialSubAgent.findFirst?.mockResolvedValue(subAgent());

      await expect(
        service.updateSubAgent('sub-1', { name: ' ' })
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.updateSubAgent('sub-1', { prompt: '' })
      ).rejects.toThrow(BadRequestException);
    });

    it('does not update a sub-agent it cannot find', async () => {
      prismaMock.editorialSubAgent.findFirst?.mockResolvedValue(null);

      await expect(service.updateSubAgent('gone', input)).rejects.toThrow(
        NotFoundException
      );
      expect(prismaMock.editorialSubAgent.update).not.toHaveBeenCalled();
    });

    it('deletes a sub-agent of the agent', async () => {
      prismaMock.editorialSubAgent.findFirst?.mockResolvedValue(subAgent());
      prismaMock.editorialSubAgent.delete?.mockResolvedValue(subAgent());

      await expect(service.deleteSubAgent('sub-1')).resolves.toMatchObject({
        id: 'sub-1',
      });
      expect(prismaMock.editorialSubAgent.delete).toHaveBeenCalledWith({
        where: { id: 'sub-1' },
      });
    });

    it('does not delete a sub-agent it cannot find', async () => {
      prismaMock.editorialSubAgent.findFirst?.mockResolvedValue(null);

      await expect(service.deleteSubAgent('gone')).rejects.toThrow(
        NotFoundException
      );
      expect(prismaMock.editorialSubAgent.delete).not.toHaveBeenCalled();
    });
  });

  describe('rules', () => {
    const actor = { userId: 'user-1', apiTokenId: null };

    beforeEach(() => {
      prismaMock.editorialAgentRule.create?.mockImplementation(({ data }) =>
        Promise.resolve(rule(data))
      );
      prismaMock.editorialAgentRule.update?.mockImplementation(({ data }) =>
        Promise.resolve(rule(data))
      );
    });

    it('adds a rule in the name of whoever wrote it', async () => {
      await expect(
        service.createRule({ text: ' Keine Helvetismen melden. ' }, actor)
      ).resolves.toMatchObject({ text: 'Keine Helvetismen melden.' });

      expect(prismaMock.editorialAgentRule.create).toHaveBeenCalledWith({
        data: {
          agentId: 'agent-1',
          text: 'Keine Helvetismen melden.',
          createdByUserId: 'user-1',
          createdByApiTokenId: null,
        },
        include: withPeople,
      });
      expect(
        prismaMock.editorialAgentFinding.findUnique
      ).not.toHaveBeenCalled();
    });

    it('remembers the finding a rule came from', async () => {
      prismaMock.editorialAgentFinding.findUnique?.mockResolvedValue({
        id: 'finding-1',
        quote: 'gegenüber Bund/BZ',
        message: '«Bund/BZ» setzt Vorwissen voraus.',
        subAgentRun: { name: 'Sprache und Verständlichkeit' },
      });

      await service.createRule(
        { text: '«Bund/BZ» nicht beanstanden.', findingId: 'finding-1' },
        { userId: 'user-2', apiTokenId: 'key-1' }
      );

      expect(prismaMock.editorialAgentFinding.findUnique).toHaveBeenCalledWith({
        where: { id: 'finding-1' },
        include: { subAgentRun: { select: { name: true } } },
      });
      expect(prismaMock.editorialAgentRule.create).toHaveBeenCalledWith({
        data: {
          agentId: 'agent-1',
          text: '«Bund/BZ» nicht beanstanden.',
          sourceSubAgentName: 'Sprache und Verständlichkeit',
          sourceQuote: 'gegenüber Bund/BZ',
          sourceMessage: '«Bund/BZ» setzt Vorwissen voraus.',
          createdByUserId: 'user-2',
          createdByApiTokenId: 'key-1',
        },
        include: withPeople,
      });
    });

    it('refuses a rule for a finding it cannot find', async () => {
      prismaMock.editorialAgentFinding.findUnique?.mockResolvedValue(null);

      await expect(
        service.createRule({ text: 'Regel', findingId: 'gone' }, actor)
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.editorialAgentRule.create).not.toHaveBeenCalled();
    });

    it('refuses a rule without text or with more than 1000 characters', async () => {
      await expect(service.createRule({ text: '  ' }, actor)).rejects.toThrow(
        BadRequestException
      );
      await expect(
        service.createRule({ text: 'a'.repeat(MAX_RULE_LENGTH + 1) }, actor)
      ).rejects.toThrow('A rule can be at most 1000 characters long.');
      expect(prismaMock.editorialAgentRule.create).not.toHaveBeenCalled();
    });

    it('changes a rule and records who did it', async () => {
      prismaMock.editorialAgentRule.findFirst?.mockResolvedValue(rule());

      await expect(
        service.updateRule(
          'rule-1',
          { text: ' Neu ', active: false },
          { userId: 'user-3', apiTokenId: null }
        )
      ).resolves.toMatchObject({ text: 'Neu', active: false });

      expect(prismaMock.editorialAgentRule.findFirst).toHaveBeenCalledWith({
        where: { id: 'rule-1', agentId: 'agent-1' },
      });
      expect(prismaMock.editorialAgentRule.update).toHaveBeenCalledWith({
        where: { id: 'rule-1' },
        data: {
          text: 'Neu',
          active: false,
          proposed: false,
          modifiedByUserId: 'user-3',
          modifiedByApiTokenId: null,
        },
        include: withPeople,
      });
    });

    it.each([
      ['switches a rule without its text', {}, { active: false }, false],
      ['words a rule without switching it', {}, { text: 'Neu' }, undefined],
      [
        'takes a suggested rule over when it is worded anew',
        { active: false, proposed: true },
        { text: 'Neu' },
        true,
      ],
    ])('%s', async (_, stored, patch, active) => {
      prismaMock.editorialAgentRule.findFirst?.mockResolvedValue(rule(stored));

      await service.updateRule('rule-1', patch, actor);

      const data =
        prismaMock.editorialAgentRule.update?.mock.calls[0][0].data ?? {};

      expect(data).toMatchObject({
        proposed: false,
        modifiedByUserId: 'user-1',
      });
      expect(data.text).toBe('text' in patch ? 'Neu' : undefined);
      expect(data.active).toBe(active);
    });

    it.each([
      ['takes suggested rules over', true],
      ['switches declined rules off, so they are not suggested again', false],
    ])('%s', async (_, accept) => {
      prismaMock.editorialAgentRule.findMany?.mockResolvedValue([rule()]);

      await expect(
        service.decideRules(['rule-1', 'rule-2'], accept, {
          userId: 'user-3',
          apiTokenId: null,
        })
      ).resolves.toEqual([rule()]);

      expect(prismaMock.editorialAgentRule.updateMany).toHaveBeenCalledWith({
        where: {
          id: { in: ['rule-1', 'rule-2'] },
          agentId: 'agent-1',
          proposed: true,
        },
        data: {
          active: accept,
          proposed: false,
          modifiedByUserId: 'user-3',
          modifiedByApiTokenId: null,
        },
      });
      expect(prismaMock.editorialAgentRule.findMany).toHaveBeenCalledWith({
        where: { id: { in: ['rule-1', 'rule-2'] }, agentId: 'agent-1' },
        orderBy: { createdAt: 'asc' },
        include: withPeople,
      });
    });

    it('does not change a rule it cannot find', async () => {
      prismaMock.editorialAgentRule.findFirst?.mockResolvedValue(null);

      await expect(
        service.updateRule('gone', { text: 'Neu', active: true }, actor)
      ).rejects.toThrow(NotFoundException);
      expect(prismaMock.editorialAgentRule.update).not.toHaveBeenCalled();
    });

    it('deletes a rule of the agent', async () => {
      prismaMock.editorialAgentRule.findFirst?.mockResolvedValue(rule());
      prismaMock.editorialAgentRule.delete?.mockResolvedValue(rule());

      await expect(service.deleteRule('rule-1')).resolves.toMatchObject({
        id: 'rule-1',
      });
      expect(prismaMock.editorialAgentRule.delete).toHaveBeenCalledWith({
        where: { id: 'rule-1' },
        include: withPeople,
      });
    });

    it('does not delete a rule it cannot find', async () => {
      prismaMock.editorialAgentRule.findFirst?.mockResolvedValue(null);

      await expect(service.deleteRule('gone')).rejects.toThrow(
        NotFoundException
      );
      expect(prismaMock.editorialAgentRule.delete).not.toHaveBeenCalled();
    });
  });
});
