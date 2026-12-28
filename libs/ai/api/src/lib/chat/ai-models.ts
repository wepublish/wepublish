import Anthropic from '@anthropic-ai/sdk';
import { AIProviderType } from '@prisma/client';
import { trimTrailingSlashes } from '@wepublish/utils/api';

import { AiChatConfig, MODELS_REQUEST_TIMEOUT_MS } from './ai-chat.model';
import { addressErrorIn, aiFetch, GEMINI_URL } from './ai-fetch';
import {
  AiHttpError,
  AiUnreachableError,
  getChatJson,
  recordOf,
} from './http-chat';
import { atOpenAiAddress, openAiProviderName } from './openai-chat';

const GEMINI_PREFIX = 'models/';

export type AiModelsConfig = Pick<AiChatConfig, 'type' | 'apiKey' | 'url'>;

export type AiModelList = {
  models: string[];
  url: string | null;
};

export type AnthropicModelsClient = Pick<Anthropic, 'models'>;

type AnthropicClientOptions = { apiKey: string; baseURL?: string };

const createAnthropicClient = (
  options: AnthropicClientOptions
): AnthropicModelsClient =>
  new Anthropic({
    ...options,
    fetch: aiFetch,
    timeout: MODELS_REQUEST_TIMEOUT_MS,
    maxRetries: 0,
  });

const sorted = (models: string[]) =>
  [...new Set(models)].sort((a, b) => a.localeCompare(b));

const records = (value: unknown) =>
  (Array.isArray(value) ? value : []).map(recordOf);

async function openAiModels(
  config: AiModelsConfig,
  fetchFn: typeof fetch
): Promise<AiModelList> {
  const { answer, url } = await atOpenAiAddress(config, baseUrl =>
    getChatJson(fetchFn, openAiProviderName(config), `${baseUrl}/models`, {
      authorization: `Bearer ${config.apiKey}`,
    })
  );

  return {
    models: sorted(
      records(answer['data']).flatMap(({ id }) =>
        typeof id === 'string' && id ? [id] : []
      )
    ),
    url,
  };
}

async function geminiModels(
  config: AiModelsConfig,
  fetchFn: typeof fetch
): Promise<AiModelList> {
  const answer = await getChatJson(
    fetchFn,
    'Gemini',
    `${trimTrailingSlashes(config.url || GEMINI_URL)}/models?pageSize=1000`,
    { 'x-goog-api-key': config.apiKey }
  );

  return {
    models: sorted(
      records(answer['models']).flatMap(
        ({ name, supportedGenerationMethods: methods }) =>
          (
            typeof name === 'string' &&
            Array.isArray(methods) &&
            methods.includes('generateContent')
          ) ?
            [
              name.startsWith(GEMINI_PREFIX) ?
                name.slice(GEMINI_PREFIX.length)
              : name,
            ]
          : []
      )
    ),
    url: config.url,
  };
}

async function anthropicModels(
  config: AiModelsConfig,
  createClient: (options: AnthropicClientOptions) => AnthropicModelsClient
): Promise<AiModelList> {
  const client = createClient({
    apiKey: config.apiKey,
    ...(config.url ? { baseURL: config.url } : {}),
  });
  const models: string[] = [];

  try {
    for await (const model of client.models.list()) {
      models.push(model.id);
    }
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) {
      throw new AiHttpError('Claude rejected the API key.', 401);
    }

    if (error instanceof Anthropic.APIConnectionError) {
      throw (
        addressErrorIn(error) ??
          new AiUnreachableError('Claude could not be reached.')
      );
    }

    if (error instanceof Anthropic.APIError && error.status) {
      throw new AiHttpError(
        `Claude answered ${error.status}: ${error.message}`,
        error.status
      );
    }

    throw error;
  }

  return { models: sorted(models), url: config.url };
}

export function listChatModels(
  config: AiModelsConfig,
  fetchFn: typeof fetch = aiFetch,
  createClient: (
    options: AnthropicClientOptions
  ) => AnthropicModelsClient = createAnthropicClient
): Promise<AiModelList> {
  switch (config.type) {
    case AIProviderType.ANTHROPIC:
      return anthropicModels(config, createClient);
    case AIProviderType.GEMINI:
      return geminiModels(config, fetchFn);
    default:
      return openAiModels(config, fetchFn);
  }
}
