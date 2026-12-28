import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AIProviderType, PrismaClient } from '@prisma/client';
import { SecretCrypto } from '@wepublish/settings/api';
import { Mock } from 'vitest';

import { AiChatService } from './ai-chat.service';
import { listChatModels } from './ai-models';
import { AiSettingCheckStatus } from './ai-setting-check.model';
import { completeWithAnthropic } from './anthropic-chat';
import { completeWithGemini } from './gemini-chat';
import { AiHttpError, AiUnreachableError } from './http-chat';
import { completeWithOpenAi } from './openai-chat';

vi.mock('./anthropic-chat', () => ({ completeWithAnthropic: vi.fn() }));
vi.mock('./openai-chat', () => ({ completeWithOpenAi: vi.fn() }));
vi.mock('./gemini-chat', () => ({ completeWithGemini: vi.fn() }));
vi.mock('./ai-models', () => ({ listChatModels: vi.fn() }));

const row = (overrides: Record<string, unknown>) => ({
  id: 'claude',
  createdAt: new Date('2026-01-01'),
  modifiedAt: new Date('2026-01-01'),
  lastLoadedAt: new Date('2026-01-01'),
  type: AIProviderType.ANTHROPIC,
  name: 'Claude',
  apiKey: 'encrypted',
  systemPrompt: null,
  model: null,
  url: null,
  ...overrides,
});

describe('AiChatService', () => {
  let service: AiChatService;
  let prismaMock: {
    settingAIProvider: {
      [m in keyof PrismaClient['settingAIProvider']]?: Mock;
    };
  };
  const request = { system: 'system', user: 'user' };

  beforeAll(() => {
    process.env['APP_SECRET_KEY'] = 'a-secret-of-at-least-16-chars';
  });

  beforeEach(async () => {
    vi.clearAllMocks();

    prismaMock = {
      settingAIProvider: {
        findMany: vi.fn().mockResolvedValue([]),
        findUnique: vi.fn(),
        update: vi.fn().mockResolvedValue({}),
      },
    };

    const module = await Test.createTestingModule({
      providers: [
        AiChatService,
        { provide: PrismaClient, useValue: prismaMock },
      ],
    }).compile();

    service = module.get(AiChatService);
  });

  describe('providers', () => {
    it('asks for the chat providers only, oldest first', async () => {
      await service.providers();

      expect(prismaMock.settingAIProvider.findMany).toHaveBeenCalledWith({
        where: {
          type: {
            in: [
              AIProviderType.ANTHROPIC,
              AIProviderType.OPENAI,
              AIProviderType.GEMINI,
              AIProviderType.WE_ASSIST,
            ],
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    });

    it('says which model answers and never returns the key', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        row({}),
        row({ id: 'gpt', type: AIProviderType.OPENAI, model: 'gpt-test' }),
      ]);

      expect(await service.providers()).toEqual([
        {
          id: 'claude',
          name: 'Claude',
          type: AIProviderType.ANTHROPIC,
          model: 'claude-opus-5-5',
          configured: true,
        },
        {
          id: 'gpt',
          name: 'Claude',
          type: AIProviderType.OPENAI,
          model: 'gpt-test',
          configured: true,
        },
      ]);
    });

    it.each([
      ['no key', row({ apiKey: null })],
      ['OpenAI without a model', row({ type: AIProviderType.OPENAI })],
      ['Gemini without a model', row({ type: AIProviderType.GEMINI })],
      [
        'We.Assist without a model',
        row({ type: AIProviderType.WE_ASSIST, url: 'https://x.test' }),
      ],
    ])('is not configured with %s', async (_, provider) => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([provider]);

      expect((await service.providers())[0].configured).toBe(false);
    });

    it('takes We.Assist without a url, which then means the gateway', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        row({ type: AIProviderType.WE_ASSIST, model: 'redaktion' }),
      ]);

      expect((await service.providers())[0].configured).toBe(true);
    });

    it('names a provider without a name by its id', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        row({ name: null }),
      ]);

      expect((await service.providers())[0].name).toBe('claude');
    });
  });

  describe('resolveProvider', () => {
    const configured = row({ id: 'first' });
    const preferred = row({ id: 'preferred' });

    it('takes the preferred provider when it is configured', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        configured,
        preferred,
      ]);

      expect((await service.resolveProvider('preferred')).id).toBe('preferred');
    });

    it('takes the first configured provider without a preference', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        row({ id: 'empty', apiKey: null }),
        configured,
        preferred,
      ]);

      expect((await service.resolveProvider(null)).id).toBe('first');
    });

    it('refuses a preferred provider that is not configured', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        configured,
        row({ id: 'preferred', apiKey: null }),
      ]);

      await expect(service.resolveProvider('preferred')).rejects.toThrow(
        new BadRequestException(
          'The AI integration "preferred" is missing its API key or model.'
        )
      );
    });

    it('falls back when the preferred provider is gone', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([configured]);

      expect((await service.resolveProvider('deleted')).id).toBe('first');
    });

    it('refuses when no provider is configured', async () => {
      prismaMock.settingAIProvider.findMany?.mockResolvedValue([
        row({ apiKey: null }),
      ]);

      await expect(service.resolveProvider(null)).rejects.toThrow(
        new BadRequestException('No AI integration is configured.')
      );
    });
  });

  describe('complete', () => {
    const stored = (overrides: Record<string, unknown>) =>
      row({ apiKey: new SecretCrypto().encrypt('plain-key'), ...overrides });

    it('answers through Claude with the decrypted key and the default model', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(stored({}));
      vi.mocked(completeWithAnthropic).mockResolvedValue('answer');

      expect(await service.complete('claude', request)).toEqual({
        text: 'answer',
        model: 'claude-opus-5-5',
      });
      expect(completeWithAnthropic).toHaveBeenCalledWith(
        {
          type: AIProviderType.ANTHROPIC,
          apiKey: 'plain-key',
          model: 'claude-opus-5-5',
          url: null,
        },
        request
      );
    });

    it.each([AIProviderType.OPENAI, AIProviderType.WE_ASSIST])(
      'answers %s through the OpenAI-compatible adapter',
      async type => {
        prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
          stored({ type, model: 'm', url: 'https://x.test' })
        );
        vi.mocked(completeWithOpenAi).mockResolvedValue('answer');

        await service.complete('p', request);

        expect(completeWithOpenAi).toHaveBeenCalledWith(
          { type, apiKey: 'plain-key', model: 'm', url: 'https://x.test' },
          request
        );
      }
    );

    it('answers through Gemini', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        stored({ type: AIProviderType.GEMINI, model: 'gemini-test' })
      );
      vi.mocked(completeWithGemini).mockResolvedValue('answer');

      expect((await service.complete('gemini', request)).model).toBe(
        'gemini-test'
      );
      expect(completeWithGemini).toHaveBeenCalled();
    });

    it('stamps when the integration was last used', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(stored({}));
      vi.mocked(completeWithAnthropic).mockResolvedValue('answer');

      await service.complete('claude', request);

      expect(prismaMock.settingAIProvider.update).toHaveBeenCalledWith({
        where: { id: 'claude' },
        data: { lastLoadedAt: expect.any(Date) },
      });
    });

    it('refuses a provider that cannot chat', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        stored({ type: AIProviderType.V0 })
      );

      await expect(service.complete('v0', request)).rejects.toThrow(
        'The AI integration "v0" is missing its API key or model.'
      );
      expect(completeWithAnthropic).not.toHaveBeenCalled();
    });

    it('refuses an unknown provider', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(null);

      await expect(service.complete('nope', request)).rejects.toThrow(
        'The AI integration "nope" is missing its API key or model.'
      );
    });
  });
  describe('check', () => {
    const encrypted = () => new SecretCrypto().encrypt('stored-key');
    const weAssist = (overrides: Record<string, unknown> = {}) =>
      row({
        id: 'we-assist',
        type: AIProviderType.WE_ASSIST,
        apiKey: encrypted(),
        model: 'glm-5.3-flash',
        ...overrides,
      });

    it('lists the models the stored key may use and says which address took it', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(weAssist());
      vi.mocked(listChatModels).mockResolvedValue({
        models: ['apertus', 'glm-5.3-flash'],
        url: 'https://chat.wepublish.cloud/api',
      });

      expect(await service.check('we-assist', {})).toEqual({
        status: AiSettingCheckStatus.OK,
        models: ['apertus', 'glm-5.3-flash'],
        url: 'https://chat.wepublish.cloud/api',
        message: null,
      });
      expect(listChatModels).toHaveBeenCalledWith({
        type: AIProviderType.WE_ASSIST,
        apiKey: 'stored-key',
        url: null,
      });
    });

    it('checks a key and an address that are not saved yet', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        weAssist({ url: 'https://old.example.com/v1' })
      );
      vi.mocked(listChatModels).mockResolvedValue({ models: ['m'], url: null });

      await service.check('we-assist', {
        apiKey: '  sk-typed  ',
        url: ' https://new.example.com/v1 ',
      });

      expect(listChatModels).toHaveBeenCalledWith({
        type: AIProviderType.WE_ASSIST,
        apiKey: 'sk-typed',
        url: 'https://new.example.com/v1',
      });
    });

    it('checks the default address when the form has emptied the url', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        weAssist({ url: 'https://old.example.com/v1' })
      );
      vi.mocked(listChatModels).mockResolvedValue({ models: ['m'], url: null });

      await service.check('we-assist', { url: '' });

      expect(listChatModels).toHaveBeenCalledWith(
        expect.objectContaining({ apiKey: 'stored-key', url: null })
      );
    });

    it.each([
      ['another address', 'https://old.example.com/v1'],
      ['an address where there was none', null],
    ])('never sends the stored key to %s', async (_, url) => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        weAssist({ url })
      );

      expect(
        await service.check('we-assist', { url: 'https://new.example.com/v1' })
      ).toEqual({
        status: AiSettingCheckStatus.KEY_NEEDED,
        models: [],
        url: null,
        message: null,
      });
      expect(listChatModels).not.toHaveBeenCalled();
    });

    it('takes the stored key for the stored address, however it is written', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        weAssist({ url: 'https://old.example.com/v1' })
      );
      vi.mocked(listChatModels).mockResolvedValue({ models: ['m'], url: null });

      await service.check('we-assist', { url: ' https://old.example.com/v1/ ' });

      expect(listChatModels).toHaveBeenCalledWith(
        expect.objectContaining({ apiKey: 'stored-key' })
      );
    });

    it('asks for a key when none is stored or typed', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        weAssist({ apiKey: null })
      );

      expect(await service.check('we-assist', { apiKey: ' ' })).toEqual({
        status: AiSettingCheckStatus.MISSING_KEY,
        models: [],
        url: null,
        message: null,
      });
      expect(listChatModels).not.toHaveBeenCalled();
    });

    it('says when the key is valid but may use no model', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(weAssist());
      vi.mocked(listChatModels).mockResolvedValue({
        models: [],
        url: 'https://api.ai.wepublish.cloud/v1',
      });

      expect(await service.check('we-assist', {})).toMatchObject({
        status: AiSettingCheckStatus.NO_MODELS,
        url: 'https://api.ai.wepublish.cloud/v1',
      });
    });

    it.each([
      [
        'a 401',
        new AiHttpError('We.Assist answered 401: Invalid API key.', 401),
      ],
      ['a 403', new AiHttpError('OpenAI answered 403: Forbidden', 403)],
      [
        'the 400 Gemini answers',
        new AiHttpError(
          'Gemini answered 400: API key not valid. Please pass a valid API key.',
          400
        ),
      ],
    ])('says the service refuses the key on %s', async (_, failure) => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(weAssist());
      vi.mocked(listChatModels).mockRejectedValue(failure);

      expect(await service.check('we-assist', {})).toEqual({
        status: AiSettingCheckStatus.INVALID_KEY,
        models: [],
        url: null,
        message: failure.message,
      });
    });

    it('says when the service cannot be reached', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(weAssist());
      vi.mocked(listChatModels).mockRejectedValue(
        new AiUnreachableError(
          'We.Assist could not be reached at https://x.test/models.'
        )
      );

      expect(await service.check('we-assist', {})).toMatchObject({
        status: AiSettingCheckStatus.UNREACHABLE,
        message: 'We.Assist could not be reached at https://x.test/models.',
      });
    });

    it('passes any other failure on as it is', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(weAssist());
      vi.mocked(listChatModels).mockRejectedValue(
        new AiHttpError('We.Assist answered 404: Not Found', 404)
      );

      expect(await service.check('we-assist', {})).toMatchObject({
        status: AiSettingCheckStatus.FAILED,
        message: 'We.Assist answered 404: Not Found',
      });
    });

    it('never stamps the integration as used', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(weAssist());
      vi.mocked(listChatModels).mockResolvedValue({ models: ['m'], url: null });

      await service.check('we-assist', {});

      expect(prismaMock.settingAIProvider.update).not.toHaveBeenCalled();
    });

    it('refuses an integration that cannot chat', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(
        row({ id: 'v0', type: AIProviderType.V0 })
      );

      await expect(service.check('v0', {})).rejects.toBeInstanceOf(
        BadRequestException
      );
    });

    it('refuses an unknown integration', async () => {
      prismaMock.settingAIProvider.findUnique?.mockResolvedValue(null);

      await expect(service.check('nope', {})).rejects.toBeInstanceOf(
        NotFoundException
      );
    });
  });
});
