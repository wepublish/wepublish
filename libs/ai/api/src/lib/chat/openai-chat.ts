import { AIProviderType } from '@prisma/client';
import { trimTrailingSlashes } from '@wepublish/utils/api';
import { scrypt } from 'crypto';
import { promisify } from 'util';

import { AiChatConfig, AiChatRequest } from './ai-chat.model';
import { aiFetch, OPENAI_URL, WE_ASSIST_URLS } from './ai-fetch';
import { streamChatCompletion } from './chat-stream';
import { AiHttpError, firstRecord, recordOf } from './http-chat';

const UNKNOWN_KEY = 401;

type OpenAiAddress = Pick<AiChatConfig, 'type' | 'apiKey' | 'url'>;

const weAssistUrlOfKey = new Map<string, string>();
const WE_ASSIST_FINGERPRINT_SALT = 'we-assist-url-cache-v1';

/** Hashing takes a while, so it must not run on the main thread. */
const scryptInBackground = promisify<string, string, number, Buffer>(scrypt);

const fingerprint = async (apiKey: string) =>
  (await scryptInBackground(apiKey, WE_ASSIST_FINGERPRINT_SALT, 32)).toString(
    'hex'
  );

export const openAiProviderName = ({ type }: Pick<AiChatConfig, 'type'>) =>
  type === AIProviderType.WE_ASSIST ? 'We.Assist' : 'OpenAI';

const weAssistUrlsFor = (key: string): string[] => {
  const known = weAssistUrlOfKey.get(key);

  return known ?
      [known, ...WE_ASSIST_URLS.filter(candidate => candidate !== known)]
    : WE_ASSIST_URLS;
};

export async function atOpenAiAddress<T>(
  config: OpenAiAddress,
  call: (baseUrl: string) => Promise<T>
): Promise<{ answer: T; url: string }> {
  const { type, apiKey, url } = config;

  if (url || type !== AIProviderType.WE_ASSIST) {
    const baseUrl = url || OPENAI_URL;

    return { answer: await call(trimTrailingSlashes(baseUrl)), url: baseUrl };
  }

  const key = await fingerprint(apiKey);
  let unknownKey: unknown;

  for (const baseUrl of weAssistUrlsFor(key)) {
    try {
      const answer = await call(trimTrailingSlashes(baseUrl));

      weAssistUrlOfKey.set(key, baseUrl);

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
  fetchFn: typeof fetch = aiFetch
): Promise<string> {
  const isWeAssist = config.type === AIProviderType.WE_ASSIST;
  const provider = openAiProviderName(config);

  const { answer } = await atOpenAiAddress(config, baseUrl =>
    streamChatCompletion({
      fetchFn,
      provider,
      url: `${baseUrl}/chat/completions`,
      headers: { authorization: `Bearer ${config.apiKey}` },
      body: {
        model: config.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.user },
        ],
        ...(request.jsonSchema && !isWeAssist ?
          { response_format: { type: 'json_object' } }
        : {}),
      },
      signal: request.signal,
    })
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
