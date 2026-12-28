import {
  CHAT_SILENCE_TIMEOUT_MS,
  MODELS_REQUEST_TIMEOUT_MS,
} from './ai-chat.model';
import { addressErrorIn } from './ai-fetch';

const MAX_ERROR_LENGTH = 500;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export const errorMessageOf = (body: string): string => {
  try {
    const parsed: unknown = JSON.parse(body);

    if (isRecord(parsed)) {
      const { error, detail, message } = parsed;

      if (isRecord(error) && typeof error['message'] === 'string') {
        return error['message'];
      }

      for (const candidate of [error, detail, message]) {
        if (typeof candidate === 'string') {
          return candidate;
        }
      }
    }
  } catch {
    return body;
  }

  return body;
};

/** Which part of the request an OpenAI-compatible server did not accept. */
const refusedParamOf = (body: string): string | undefined => {
  try {
    const param = recordOf(recordOf(JSON.parse(body))['error'])['param'];

    return typeof param === 'string' ? param : undefined;
  } catch {
    return undefined;
  }
};

export class AiHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly param?: string
  ) {
    super(message);
  }
}

export class AiUnreachableError extends Error {}

export const noAnswerInTime = (provider: string) =>
  new Error(`${provider} did not answer in time.`);

export async function readChatJson(
  provider: string,
  response: Response
): Promise<Record<string, unknown>> {
  const text = await response.text();

  if (!response.ok) {
    throw new AiHttpError(
      `${provider} answered ${response.status}: ${errorMessageOf(text).slice(0, MAX_ERROR_LENGTH)}`,
      response.status,
      refusedParamOf(text)
    );
  }

  try {
    const parsed: unknown = JSON.parse(text);

    return isRecord(parsed) ? parsed : {};
  } catch {
    throw new Error(`${provider} did not answer with JSON.`);
  }
}

export async function postChatJson(
  fetchFn: typeof fetch,
  provider: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal
): Promise<Record<string, unknown>> {
  const timeout = AbortSignal.timeout(CHAT_SILENCE_TIMEOUT_MS);

  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([timeout, ...(signal ? [signal] : [])]),
    });

    return await readChatJson(provider, response);
  } catch (error) {
    throw timeout.aborted && !signal?.aborted ?
        noAnswerInTime(provider)
      : error;
  }
}

export async function getChatJson(
  fetchFn: typeof fetch,
  provider: string,
  url: string,
  headers: Record<string, string>
): Promise<Record<string, unknown>> {
  let response: Response;

  try {
    response = await fetchFn(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(MODELS_REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw (
      addressErrorIn(error) ??
        new AiUnreachableError(`${provider} could not be reached at ${url}.`)
    );
  }

  return readChatJson(provider, response);
}

export const firstRecord = (value: unknown): Record<string, unknown> =>
  Array.isArray(value) && isRecord(value[0]) ? value[0] : {};

export const recordOf = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};
