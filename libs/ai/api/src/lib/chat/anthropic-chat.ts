import Anthropic from '@anthropic-ai/sdk';

import {
  AiChatConfig,
  AiChatRequest,
  CHAT_REQUEST_TIMEOUT_MS,
} from './ai-chat.model';
import { addressErrorIn, aiFetch } from './ai-fetch';
import { noAnswerInTime } from './http-chat';

export type AnthropicClient = Pick<Anthropic, 'messages' | 'beta'>;

type AnthropicClientOptions = {
  apiKey: string;
  baseURL?: string;
  timeout?: number;
};

const MAX_OUTPUT_TOKENS = 32000;
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const MODELS_WITH_SERVER_SIDE_FALLBACK = [
  'claude-fable-5-2',
  'claude-fable-5-1',
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-sonnet-5-5',
];

const createAnthropicClient = (
  options: AnthropicClientOptions
): AnthropicClient =>
  new Anthropic({
    ...options,
    fetch: aiFetch,
    timeout: CHAT_REQUEST_TIMEOUT_MS,
  });

const describeFailure = (error: unknown, model: string): Error => {
  if (error instanceof Anthropic.AuthenticationError) {
    return new Error('Claude rejected the API key.');
  }

  if (error instanceof Anthropic.PermissionDeniedError) {
    return new Error(`Claude does not allow this API key to use "${model}".`);
  }

  if (error instanceof Anthropic.NotFoundError) {
    return new Error(`Claude does not know the model "${model}".`);
  }

  if (error instanceof Anthropic.RateLimitError) {
    return new Error('Claude is rate limited, try again later.');
  }

  if (error instanceof Anthropic.APIConnectionError) {
    return new Error('Claude could not be reached.');
  }

  if (error instanceof Anthropic.APIError) {
    return new Error(`Claude failed: ${error.message}`);
  }

  return error instanceof Error ? error : new Error(String(error));
};

const textOf = (content: readonly { type: string }[]): string =>
  content
    .flatMap(block =>
      (
        block.type === 'text' &&
        'text' in block &&
        typeof block.text === 'string'
      ) ?
        [block.text]
      : []
    )
    .join('');

export async function completeWithAnthropic(
  config: AiChatConfig,
  request: AiChatRequest,
  createClient: (
    options: AnthropicClientOptions
  ) => AnthropicClient = createAnthropicClient
): Promise<string> {
  const client = createClient({
    apiKey: config.apiKey,
    ...(config.url ? { baseURL: config.url } : {}),
  });

  const params = {
    model: config.model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system: request.system,
    messages: [{ role: 'user' as const, content: request.user }],
    ...(request.jsonSchema ?
      {
        output_config: {
          format: {
            type: 'json_schema' as const,
            schema: request.jsonSchema,
          },
        },
      }
    : {}),
  };

  // The timeout of the SDK is per attempt and ends once the headers are there.
  const timeout = AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS);
  const options = {
    signal: AbortSignal.any([
      timeout,
      ...(request.signal ? [request.signal] : []),
    ]),
  };
  const useFallback =
    !config.url && MODELS_WITH_SERVER_SIDE_FALLBACK.includes(config.model);

  try {
    const message =
      useFallback ?
        await client.beta.messages
          .stream(
            { ...params, betas: [FALLBACK_BETA], fallbacks: 'default' },
            options
          )
          .finalMessage()
      : await client.messages.stream(params, options).finalMessage();

    if (message.stop_reason === 'refusal') {
      const category = message.stop_details?.category;

      throw new Error(
        `Claude declined the request${category ? ` (${category})` : ''}.`
      );
    }

    if (message.stop_reason === 'max_tokens') {
      throw new Error('Claude ran out of output tokens before it finished.');
    }

    const text = textOf(message.content);

    if (!text) {
      throw new Error('Claude returned no text.');
    }

    return text;
  } catch (error) {
    throw timeout.aborted && !request.signal?.aborted ?
        noAnswerInTime('Claude')
      : (addressErrorIn(error) ?? describeFailure(error, config.model));
  }
}
