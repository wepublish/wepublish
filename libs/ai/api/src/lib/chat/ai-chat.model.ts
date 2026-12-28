import { AIProviderType } from '@prisma/client';

export type AiChatConfig = {
  type: AIProviderType;
  apiKey: string;
  model: string;
  url: string | null;
};

export type AiChatRequest = {
  system: string;
  user: string;
  jsonSchema?: Record<string, unknown>;
  /** Ends the request when the answer is no longer wanted. */
  signal?: AbortSignal;
};

export const CHAT_PROVIDER_TYPES: readonly AIProviderType[] = [
  AIProviderType.ANTHROPIC,
  AIProviderType.OPENAI,
  AIProviderType.GEMINI,
  AIProviderType.WE_ASSIST,
];

export const DEFAULT_CHAT_MODELS: Partial<Record<AIProviderType, string>> = {
  [AIProviderType.ANTHROPIC]: 'claude-opus-5-5',
};

/** A model that thinks first can be at work for 5 to 10 minutes. */
export const CHAT_REQUEST_TIMEOUT_MS = 15 * 60_000;
/**
 * Without a sign of life for this long, nothing will come. Has to stay below
 * the 5 minutes after which the fetch of Node gives up with «fetch failed».
 */
export const CHAT_SILENCE_TIMEOUT_MS = 290_000;
export const MODELS_REQUEST_TIMEOUT_MS = 20_000;
