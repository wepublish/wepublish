import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AIProviderType,
  PrismaClient,
  SettingAIProvider,
} from '@prisma/client';
import {
  CreateSettingAIProviderInput,
  UpdateSettingAIProviderInput,
  SettingAIProviderFilter,
} from './ai-settings.model';
import { PrimeDataLoader } from '@wepublish/utils/api';
import { AISettingsDataloaderService } from './ai-settings-dataloader.service';
import { NamespaceResets } from '@wepublish/kv-ttl-cache/api';
import { SecretCrypto } from './secrets-crypto';
import { encryptSecrets } from './encrypt-secrets';
import { needsKeyAgain } from './ai-key-address';

@Injectable()
export class AISettingsService {
  private readonly crypto = new SecretCrypto();

  constructor(
    private prisma: PrismaClient,
    private resets: NamespaceResets
  ) {}

  private encryptSecretsIfPresent<T extends { apiKey?: string | null }>(
    data: T
  ): T {
    return encryptSecrets(data, ['apiKey'], value =>
      this.crypto.encrypt(value)
    );
  }

  @PrimeDataLoader(AISettingsDataloaderService, 'id')
  async aiSettingsList(
    filter?: SettingAIProviderFilter
  ): Promise<SettingAIProvider[]> {
    const data = await this.prisma.settingAIProvider.findMany({
      where: filter,
      orderBy: {
        createdAt: 'desc',
      },
    });
    return data;
  }

  @PrimeDataLoader(AISettingsDataloaderService, 'id')
  async aiSetting(id: string): Promise<SettingAIProvider> {
    const data = await this.prisma.settingAIProvider.findUnique({
      where: { id },
    });

    if (!data) {
      throw new NotFoundException(`AI Setting with id ${id} not found`);
    }

    return data;
  }

  @PrimeDataLoader(AISettingsDataloaderService, 'id')
  async createAISetting(
    input: CreateSettingAIProviderInput
  ): Promise<SettingAIProvider> {
    const data = this.encryptSecretsIfPresent(input);

    const returnValue = await this.prisma.settingAIProvider.upsert({
      where: { id: data.id },
      create: data,
      update: {},
    });
    await this.resets.reset('settings:ai');
    return returnValue;
  }

  @PrimeDataLoader(AISettingsDataloaderService, 'id')
  async updateAISetting(
    input: UpdateSettingAIProviderInput
  ): Promise<SettingAIProvider> {
    const data = this.encryptSecretsIfPresent(input);
    const { id, ...updateData } = data;

    const existingSetting = await this.prisma.settingAIProvider.findUnique({
      where: { id },
    });

    if (!existingSetting) {
      throw new NotFoundException(`AI Setting with id ${id} not found`);
    }

    if (
      input.apiKey !== null &&
      !input.apiKey?.trim() &&
      needsKeyAgain(existingSetting, input.url)
    ) {
      throw new BadRequestException(
        'The stored key only goes to the address it was saved for. Send the apiKey again together with the new url.'
      );
    }

    const filteredUpdateData = Object.fromEntries(
      Object.entries(updateData).filter(([_, value]) => value !== undefined)
    );
    const returnValue = await this.prisma.settingAIProvider.update({
      where: { id },
      data: filteredUpdateData,
    });
    await this.resets.reset('settings:ai');
    return returnValue;
  }

  @PrimeDataLoader(AISettingsDataloaderService, 'id')
  async deleteAISetting(id: string): Promise<SettingAIProvider> {
    const existingSetting = await this.prisma.settingAIProvider.findUnique({
      where: { id },
    });

    if (!existingSetting) {
      throw new NotFoundException(`AI Setting with id ${id} not found`);
    }

    if (existingSetting.type === AIProviderType.V0) {
      throw new BadRequestException(
        'The v0 integration is built in and cannot be deleted.'
      );
    }

    // Without its provider an assistant would send texts to another service.
    if (await this.prisma.editorialAgent.count({ where: { providerId: id } })) {
      throw new BadRequestException(
        'The editorial assistant answers with this integration. Choose another one for it first.'
      );
    }

    const returnValue = await this.prisma.settingAIProvider.delete({
      where: { id },
    });
    await this.resets.reset('settings:ai');
    return returnValue;
  }
}
