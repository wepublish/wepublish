import { Agent, request } from 'undici';
import { HostLookup, resolveTarget } from './outgoing-request-guard';

export const MAX_RESPONSE_BYTES = 64 * 1024;
export const DEFAULT_TIMEOUT_MS = 15_000;

const USER_AGENT = 'We.Publish-Webhooks/1.0 (+https://wepublish.ch)';

export type WebhookHttpResponse = {
  status: number;
  /** At most {@link MAX_RESPONSE_BYTES}, as text. */
  body: string;
  retryAfter: string | null;
};

export type WebhookHttpClientOptions = {
  allowPrivateTargets: boolean;
  /** For the whole exchange, from connecting to the last byte read. */
  timeoutMs?: number;
  lookup?: HostLookup;
};

/**
 * Sends one webhook request. Every call passes the outgoing-request guard
 * first and then connects to the address the guard checked. Redirects are
 * never followed: the target of one was not checked, and a receiver that
 * moved has to be changed on the endpoint.
 */
export class WebhookHttpClient {
  constructor(private readonly options: WebhookHttpClientOptions) {}

  async post(
    url: string,
    headers: Record<string, string>,
    body: string
  ): Promise<WebhookHttpResponse> {
    const timeoutMs = this.options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const target = await resolveTarget(url, this.options);

    const agent = new Agent({
      connect: {
        timeout: timeoutMs,
        minVersion: 'TLSv1.2',
        // Node asks with `all: true` when it may try several addresses.
        lookup: (_hostname, options, callback) => {
          if (options.all) {
            callback(null, [
              { address: target.address, family: target.family },
            ]);
          } else {
            callback(null, target.address, target.family);
          }
        },
      },
    });
    const signal = AbortSignal.timeout(timeoutMs);

    try {
      const response = await request(target.url, {
        method: 'POST',
        dispatcher: agent,
        signal,
        headers: {
          ...headers,
          'content-type': 'application/json',
          'user-agent': USER_AGENT,
        },
        body,
      });

      const retryAfter = response.headers['retry-after'];

      return {
        status: response.statusCode,
        body: await readCapped(response.body),
        retryAfter:
          (Array.isArray(retryAfter) ? retryAfter[0] : retryAfter) ?? null,
      };
    } catch (error) {
      if (signal.aborted) {
        throw new Error(`The request timed out after ${timeoutMs} ms.`);
      }

      throw error;
    } finally {
      void agent.destroy().catch(() => undefined);
    }
  }
}

const readCapped = async (
  stream: AsyncIterable<Buffer> & { destroy(): unknown }
): Promise<string> => {
  const chunks: Buffer[] = [];
  let size = 0;

  for await (const chunk of stream) {
    chunks.push(chunk);
    size += chunk.length;

    if (size >= MAX_RESPONSE_BYTES) {
      stream.destroy();
      break;
    }
  }

  return Buffer.concat(chunks).subarray(0, MAX_RESPONSE_BYTES).toString('utf8');
};
