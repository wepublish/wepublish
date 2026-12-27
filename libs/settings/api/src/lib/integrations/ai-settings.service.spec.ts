import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AIProviderType,
  PrismaClient,
  SettingAIProvider,
} from '@prisma/client';
import { NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { CanDeleteAISettings } from '@wepublish/permissions';
import { MockInstance } from 'vitest';
import { AISettingsDataloaderService } from './ai-settings-dataloader.service';
import { AISettingsResolver } from './ai-settings.resolver';
import { AISettingsService } from './ai-settings.service';
import { SecretCrypto } from './secrets-crypto';

const claude = {
  id: 'claude',
  name: 'Claude',
  type: AIProviderType.ANTHROPIC,
  apiKey: 'encrypted',
  systemPrompt: null,
  model: 'claude-opus-5-5',
  url: null,
  createdAt: new Date('2026-01-01'),
  modifiedAt: new Date('2026-01-01'),
  lastLoadedAt: new Date('2026-01-01'),
} as SettingAIProvider;

describe('AISettingsService', () => {
  let service: AISettingsService;
  let prisma: PrismaClient;
  let resets: { reset: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    resets = { reset: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule],
      providers: [
        AISettingsService,
        { provide: NamespaceResets, useValue: resets },
        { provide: AISettingsDataloaderService, useValue: { prime: vi.fn() } },
      ],
    }).compile();

    prisma = module.get(PrismaClient);
    service = module.get(AISettingsService);
  });

  afterEach(() => vi.restoreAllMocks());

  test('stores the model and the url of a chat integration, and its key encrypted', async () => {
    const upsert = vi
      .spyOn(prisma.settingAIProvider, 'upsert')
      .mockResolvedValue(claude);

    await service.createAISetting({
      id: 'we-assist',
      type: AIProviderType.WE_ASSIST,
      name: 'We.Assist',
      apiKey: 'sk-plain',
      model: 'gpt-oss',
      url: 'https://gateway.example.com/v1',
    });

    const data = upsert.mock.calls[0][0].create as Record<string, string>;

    expect(data).toMatchObject({
      id: 'we-assist',
      type: AIProviderType.WE_ASSIST,
      model: 'gpt-oss',
      url: 'https://gateway.example.com/v1',
    });
    expect(new SecretCrypto().decrypt(data['apiKey'])).toBe('sk-plain');
  });

  test('updates the model without touching the stored key', async () => {
    vi.spyOn(prisma.settingAIProvider, 'findUnique').mockResolvedValue(claude);
    const update = vi
      .spyOn(prisma.settingAIProvider, 'update')
      .mockResolvedValue(claude);

    await service.updateAISetting({ id: 'claude', model: 'claude-fable-5-2' });

    expect(update).toHaveBeenCalledWith({
      where: { id: 'claude' },
      data: { model: 'claude-fable-5-2' },
    });
  });

  describe('changing the address', () => {
    const weAssist = {
      ...claude,
      type: AIProviderType.WE_ASSIST,
      url: 'https://gateway.example.com/v1',
    };
    let update: MockInstance;

    beforeEach(() => {
      vi.spyOn(prisma.settingAIProvider, 'findUnique').mockResolvedValue(
        weAssist
      );
      update = vi
        .spyOn(prisma.settingAIProvider, 'update')
        .mockResolvedValue(weAssist);
    });

    test.each([undefined, '', '  '])(
      'needs the key again, so the stored one is never sent elsewhere (%j)',
      async apiKey => {
        await expect(
          service.updateAISetting({
            id: 'claude',
            url: 'https://elsewhere.example.com/v1',
            apiKey,
          })
        ).rejects.toThrow(BadRequestException);
        expect(update).not.toHaveBeenCalled();
      }
    );

    test('is fine together with a key', async () => {
      await service.updateAISetting({
        id: 'claude',
        url: 'https://elsewhere.example.com/v1',
        apiKey: 'sk-new',
      });

      expect(update).toHaveBeenCalled();
    });

    test.each(['https://gateway.example.com/v1/', '', undefined])(
      'needs no key for the same address or the one of the service (%j)',
      async url => {
        await service.updateAISetting({ id: 'claude', name: 'Neu', url });

        expect(update).toHaveBeenCalled();
      }
    );
  });

  test('keeps an integration that an assistant answers with', async () => {
    vi.spyOn(prisma.settingAIProvider, 'findUnique').mockResolvedValue(claude);
    vi.spyOn(prisma.editorialAgent, 'count').mockResolvedValue(1);
    const remove = vi
      .spyOn(prisma.settingAIProvider, 'delete')
      .mockResolvedValue(claude);

    await expect(service.deleteAISetting('claude')).rejects.toThrow(
      BadRequestException
    );
    expect(remove).not.toHaveBeenCalled();
  });

  test('deletes an integration and drops the cached settings', async () => {
    vi.spyOn(prisma.editorialAgent, 'count').mockResolvedValue(0);
    vi.spyOn(prisma.settingAIProvider, 'findUnique').mockResolvedValue(claude);
    const remove = vi
      .spyOn(prisma.settingAIProvider, 'delete')
      .mockResolvedValue(claude);

    await expect(service.deleteAISetting('claude')).resolves.toBe(claude);

    expect(remove).toHaveBeenCalledWith({ where: { id: 'claude' } });
    expect(resets.reset).toHaveBeenCalledWith('settings:ai');
  });

  test('keeps the built-in v0 integration', async () => {
    vi.spyOn(prisma.settingAIProvider, 'findUnique').mockResolvedValue({
      ...claude,
      id: 'v0',
      type: AIProviderType.V0,
    });
    const remove = vi
      .spyOn(prisma.settingAIProvider, 'delete')
      .mockResolvedValue(claude);

    await expect(service.deleteAISetting('v0')).rejects.toThrow(
      BadRequestException
    );
    expect(remove).not.toHaveBeenCalled();
  });

  test('does not delete an integration it cannot find', async () => {
    vi.spyOn(prisma.settingAIProvider, 'findUnique').mockResolvedValue(null);

    await expect(service.deleteAISetting('gone')).rejects.toThrow(
      NotFoundException
    );
  });
});

describe('AISettingsResolver', () => {
  test('deleting an integration needs its own permission', () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_METADATA_KEY,
        (AISettingsResolver.prototype as unknown as Record<string, object>)[
          'deleteAISetting'
        ]
      )
    ).toEqual([CanDeleteAISettings]);
  });
});
