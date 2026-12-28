import {
  createPublicLookup,
  isNotPublicAddressError,
  isPublicHost,
} from '@wepublish/utils/api';
import type { lookup as dnsLookup } from 'node:dns';
import { Agent, fetch as undiciFetch } from 'undici';

export const OPENAI_URL = 'https://api.openai.com/v1';
export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';
export const WE_ASSIST_URLS = [
  'https://api.ai.wepublish.cloud/v1',
  'https://chat.wepublish.cloud/api',
];
const ANTHROPIC_URL = 'https://api.anthropic.com';

/** Inside our own network, their names may lead to an internal address. */
const KNOWN_ORIGINS = new Set(
  [OPENAI_URL, GEMINI_URL, ANTHROPIC_URL, ...WE_ASSIST_URLS].map(
    url => new URL(url).origin
  )
);

const MEGABYTE = 1024 * 1024;
export const MAX_ANSWER_BYTES = 5 * MEGABYTE;
/** Every word comes in an event of its own, the thoughts of the model too. */
export const MAX_STREAM_BYTES = 50 * MEGABYTE;

export class AiAddressError extends Error {
  constructor() {
    super(
      'The address of the AI service has to start with https:// and be reachable from the public internet.'
    );
  }
}

type AiFetchOptions = {
  lookup?: typeof dnsLookup;
  publicFetch?: (url: string, init: object) => Promise<unknown>;
};

const mayBePublic = (url: URL | null) =>
  !!url &&
  url.protocol === 'https:' &&
  !url.username &&
  !url.password &&
  isPublicHost(url.hostname);

/** A server that never stops sending must not fill our memory. */
const limited = (response: Response): Response => {
  if (!response.body) {
    return response;
  }

  const isStream = response.headers
    .get('content-type')
    ?.includes('text/event-stream');
  const maxBytes = isStream ? MAX_STREAM_BYTES : MAX_ANSWER_BYTES;
  let size = 0;

  return new Response(
    response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          size += chunk.byteLength;

          if (size > maxBytes) {
            throw new Error('The AI service sent far too long an answer.');
          }

          controller.enqueue(chunk);
        },
      })
    ),
    response
  );
};

/**
 * Everybody who may edit an integration chooses the address, so it must not
 * lead into our own network, and no redirect may carry the key elsewhere.
 */
export const createAiFetch = ({
  lookup,
  publicFetch = (url, init) => undiciFetch(url, init),
}: AiFetchOptions = {}): typeof fetch => {
  const dispatcher = new Agent({
    connect: { lookup: createPublicLookup(lookup) },
  });

  return async (input, init) => {
    const address = String(input);
    const url = URL.parse(address);

    if (url && KNOWN_ORIGINS.has(url.origin)) {
      return limited(await fetch(address, { ...init, redirect: 'error' }));
    }

    if (!mayBePublic(url)) {
      throw new AiAddressError();
    }

    try {
      return limited(
        (await publicFetch(address, {
          ...init,
          redirect: 'error',
          dispatcher,
        })) as Response
      );
    } catch (error) {
      throw isNotPublicAddressError(error) ? new AiAddressError() : error;
    }
  };
};

export const aiFetch = createAiFetch();

/** SDKs wrap what their fetch threw. */
export const addressErrorIn = (error: unknown): AiAddressError | undefined =>
  error instanceof AiAddressError ? error
  : error instanceof Error && error.cause ? addressErrorIn(error.cause)
  : undefined;
