import { AIProviderType } from '@prisma/client';
import { createHash } from 'crypto';

import { AiChatConfig, AiChatRequest } from './ai-chat.model';
import {
  AiHttpError,
  firstRecord,
  postChatJson,
  recordOf,
  trimTrailingSlash,
} from './http-chat';

const OPENAI_URL = 'https://api.openai.com/v1';
const WE_ASSIST_URLS = [
  'https://api.ai.wepublish.cloud/v1',
  'https://chat.wepublish.cloud/api',
];
const UNKNOWN_KEY = 401;

type OpenAiAddress = Pick<AiChatConfig, 'type' | 'apiKey' | 'url'>;

const weAssistUrlOfKey = new Map<string, string>();

const fingerprint = (apiKey: string) =>
  createHash('sha256').update(apiKey).digest('hex');

export const openAiProviderName = ({ type }: Pick<AiChatConfig, 'type'>) =>
  type === AIProviderType.WE_ASSIST ? 'We.Assist' : 'OpenAI';

function baseUrlsOf({ type, apiKey, url }: OpenAiAddress): string[] {
  if (url) {
    return [url];
  }

  if (type !== AIProviderType.WE_ASSIST) {
    return [OPENAI_URL];
  }

  const known = weAssistUrlOfKey.get(fingerprint(apiKey));

  return known ?
      [known, ...WE_ASSIST_URLS.filter(candidate => candidate !== known)]
    : WE_ASSIST_URLS;
}

export async function atOpenAiAddress<T>(
  config: OpenAiAddress,
  call: (baseUrl: string) => Promise<T>
): Promise<{ answer: T; url: string }> {
  const baseUrls = baseUrlsOf(config);
  let unknownKey: unknown;

  for (const baseUrl of baseUrls) {
    try {
      const answer = await call(trimTrailingSlash(baseUrl));

      if (baseUrls.length > 1) {
        weAssistUrlOfKey.set(fingerprint(config.apiKey), baseUrl);
      }

      return { answer, url: baseUrl };
    } catch (error) {
      if (!(error instanceof AiHttpError) || error.status !== UNKNOWN_KEY) {
        throw error;
      }

      unknownKey ??= error;
    }
  }

  throw unknownKey;
}

export async function completeWithOpenAi(
  config: AiChatConfig,
  request: AiChatRequest,
  fetchFn: typeof fetch = fetch
): Promise<string> {
  const isWeAssist = config.type === AIProviderType.WE_ASSIST;
  const provider = openAiProviderName(config);

  const { answer } = await atOpenAiAddress(config, baseUrl =>
    postChatJson(
      fetchFn,
      provider,
      `${baseUrl}/chat/completions`,
      { authorization: `Bearer ${config.apiKey}` },
      {
        model: config.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        ...(request.jsonSchema && !isWeAssist ?
          { response_format: { type: 'json_object' } }
        : {}),
      },
      request.signal
    )
  );

  const choice = firstRecord(answer['choices']);
  const message = recordOf(choice['message']);

  if (typeof message['refusal'] === 'string' && message['refusal']) {
    throw new Error(`${provider} declined the request: ${message['refusal']}`);
  }

  if (choice['finish_reason'] === 'length') {
    throw new Error(`${provider} ran out of output tokens before it finished.`);
  }

  if (typeof message['content'] !== 'string' || !message['content']) {
    throw new Error(`${provider} returned no text.`);
  }

  return message['content'];
}
