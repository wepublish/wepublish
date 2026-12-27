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
import { needsKeyAgain, SecretCrypto } from '@wepublish/settings/api';

import {
  AiChatConfig,
  AiChatRequest,
  CHAT_PROVIDER_TYPES,
  DEFAULT_CHAT_MODELS,
} from './ai-chat.model';
import { listChatModels } from './ai-models';
import { AiSettingCheck, AiSettingCheckStatus } from './ai-setting-check.model';
import { completeWithAnthropic } from './anthropic-chat';
import { completeWithGemini } from './gemini-chat';
import { AiHttpError, AiUnreachableError } from './http-chat';
import { completeWithOpenAi } from './openai-chat';

export type AiChatProvider = {
  id: string;
  name: string;
  type: AIProviderType;
  model: string | null;
  configured: boolean;
};

export type AiChatAnswer = {
  text: string;
  model: string;
};

const modelOf = (provider: SettingAIProvider): string | null =>
  provider.model?.trim() || DEFAULT_CHAT_MODELS[provider.type] || null;

const isConfigured = (provider: SettingAIProvider): boolean =>
  CHAT_PROVIDER_TYPES.includes(provider.type) &&
  !!provider.apiKey &&
  !!modelOf(provider);

const KEY_REFUSED = [401, 403];
const KEY_REFUSED_BY_GEMINI = /API key not valid/i;

const refusesKey = (error: AiHttpError) =>
  KEY_REFUSED.includes(error.status) ||
  (error.status === 400 && KEY_REFUSED_BY_GEMINI.test(error.message));

const failedCheck = (error: unknown): AiSettingCheck => {
  const message = error instanceof Error ? error.message : String(error);
  const status =
    error instanceof AiUnreachableError ? AiSettingCheckStatus.UNREACHABLE
    : error instanceof AiHttpError && refusesKey(error) ?
      AiSettingCheckStatus.INVALID_KEY
    : AiSettingCheckStatus.FAILED;

  return { status, models: [], url: null, message };
};

const notConfigured = (id: string) =>
  new BadRequestException(
    `The AI integration "${id}" is missing its API key or model.`
  );

@Injectable()
export class AiChatService {
  constructor(private prisma: PrismaClient) {}

  async providers(): Promise<AiChatProvider[]> {
    const providers = await this.prisma.settingAIProvider.findMany({
      where: { type: { in: [...CHAT_PROVIDER_TYPES] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return providers.map(provider => ({
      id: provider.id,
      name: provider.name || provider.id,
      type: provider.type,
      model: modelOf(provider),
      configured: isConfigured(provider),
    }));
  }

  async resolveProvider(preferredId?: string | null): Promise<AiChatProvider> {
    const providers = await this.providers();
    const preferred = providers.find(({ id }) => id === preferredId);

    if (preferred && !preferred.configured) {
      throw notConfigured(preferred.id);
    }

    const provider =
      preferred ?? providers.find(({ configured }) => configured);

    if (!provider) {
      throw new BadRequestException('No AI integration is configured.');
    }

    return provider;
  }

  async complete(
    providerId: string,
    request: AiChatRequest
  ): Promise<AiChatAnswer> {
    const provider = await this.prisma.settingAIProvider.findUnique({
      where: { id: providerId },
    });
    const model = provider && modelOf(provider);

    if (!provider?.apiKey || !model || !isConfigured(provider)) {
      throw notConfigured(providerId);
    }

    const config: AiChatConfig = {
      type: provider.type,
      apiKey: new SecretCrypto().decrypt(provider.apiKey),
      model,
      url: provider.url?.trim() || null,
    };

    await this.prisma.settingAIProvider.update({
      where: { id: providerId },
      data: { lastLoadedAt: new Date() },
    });

    return { text: await this.dispatch(config, request), model };
  }

  async check(
    providerId: string,
    form: { apiKey?: string | null; url?: string | null }
  ): Promise<AiSettingCheck> {
    const provider = await this.prisma.settingAIProvider.findUnique({
      where: { id: providerId },
    });

    if (!provider) {
      throw new NotFoundException(`AI Setting with id ${providerId} not found`);
    }

    if (!CHAT_PROVIDER_TYPES.includes(provider.type)) {
      throw new BadRequestException(
        `The AI integration "${providerId}" has no models to check.`
      );
    }

    const typedKey = form.apiKey?.trim();

    if (!typedKey && needsKeyAgain(provider, form.url)) {
      return {
        status: AiSettingCheckStatus.KEY_NEEDED,
        models: [],
        url: null,
        message: null,
      };
    }

    const apiKey =
      typedKey ||
      (provider.apiKey ? new SecretCrypto().decrypt(provider.apiKey) : null);

    if (!apiKey) {
      return {
        status: AiSettingCheckStatus.MISSING_KEY,
        models: [],
        url: null,
        message: null,
      };
    }

    const url = (form.url === undefined ? provider.url : form.url)?.trim();

    try {
      const { models, url: acceptedAt } = await listChatModels({
        type: provider.type,
        apiKey,
        url: url || null,
      });

      return {
        status:
          models.length ?
            AiSettingCheckStatus.OK
          : AiSettingCheckStatus.NO_MODELS,
        models,
        url: acceptedAt,
        message: null,
      };
    } catch (error) {
      return failedCheck(error);
    }
  }

  private dispatch(config: AiChatConfig, request: AiChatRequest) {
    switch (config.type) {
      case AIProviderType.ANTHROPIC:
        return completeWithAnthropic(config, request);
      case AIProviderType.GEMINI:
        return completeWithGemini(config, request);
      default:
        return completeWithOpenAi(config, request);
    }
  }
}
