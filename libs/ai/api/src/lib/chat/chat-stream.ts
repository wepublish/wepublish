import {
  CHAT_REQUEST_TIMEOUT_MS,
  CHAT_SILENCE_TIMEOUT_MS,
} from './ai-chat.model';
import {
  AiHttpError,
  errorMessageOf,
  firstRecord,
  noAnswerInTime,
  readChatJson,
  recordOf,
} from './http-chat';

const DATA = 'data:';
const DONE = '[DONE]';

type StreamEvent = Record<string, unknown> | typeof DONE;

export type ChatStream = {
  fetchFn: typeof fetch;
  provider: string;
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
  /** What to send instead when the account may not stream the model. */
  bodyWithoutStream?: Record<string, unknown>;
  signal?: AbortSignal;
  /**
   * Puts the pieces together to what the same request answers without a stream.
   * Nothing means that the answer broke off.
   */
  read: (
    events: AsyncIterable<StreamEvent>
  ) => Promise<Record<string, unknown> | undefined>;
};

async function* linesOf(
  body: ReadableStream<Uint8Array>,
  onSignOfLife: () => void
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = '';

  for await (const chunk of body) {
    onSignOfLife();

    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');

    rest = lines.pop() ?? '';
    yield* lines;
  }

  yield rest + decoder.decode();
}

async function* eventsOf(
  provider: string,
  body: ReadableStream<Uint8Array>,
  onSignOfLife: () => void
): AsyncGenerator<StreamEvent> {
  for await (const line of linesOf(body, onSignOfLife)) {
    const data = line.startsWith(DATA) ? line.slice(DATA.length).trim() : '';

    if (!data) {
      continue;
    }

    if (data === DONE) {
      yield DONE;

      return;
    }

    const event = recordOf(JSON.parse(data));

    if (event['error']) {
      throw new Error(`${provider} failed: ${errorMessageOf(data)}`);
    }

    yield event;
  }
}

const readCompletion: ChatStream['read'] = async events => {
  const pieces: Record<'content' | 'refusal', string[]> = {
    content: [],
    refusal: [],
  };
  let finishReason: unknown;
  let isWhole = false;

  for await (const event of events) {
    if (event === DONE) {
      isWhole = true;
      break;
    }

    const choice = firstRecord(event['choices']);
    const delta = recordOf(choice['delta']);

    for (const field of ['content', 'refusal'] as const) {
      const piece = delta[field];

      if (typeof piece === 'string') {
        pieces[field].push(piece);
      }
    }

    if (choice['finish_reason']) {
      finishReason = choice['finish_reason'];
      isWhole = true;
    }
  }

  return isWhole ?
      {
        choices: [
          {
            finish_reason: finishReason,
            message: {
              content: pieces.content.join(''),
              refusal: pieces.refusal.join(''),
            },
          },
        ],
      }
    : undefined;
};

/**
 * A model that thinks first can take many minutes. As a stream it shows that it
 * is still at work, so only one that has gone silent is given up early.
 */
export async function streamChat({
  fetchFn,
  provider,
  url,
  headers,
  body,
  bodyWithoutStream,
  signal,
  read,
}: ChatStream): Promise<Record<string, unknown>> {
  const silence = new AbortController();
  const timer = setTimeout(() => silence.abort(), CHAT_SILENCE_TIMEOUT_MS);
  const outOfTime = AbortSignal.any([
    silence.signal,
    AbortSignal.timeout(CHAT_REQUEST_TIMEOUT_MS),
  ]);

  const ask = async (question: Record<string, unknown>) => {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(question),
      signal: AbortSignal.any([outOfTime, ...(signal ? [signal] : [])]),
    });
    const isStream = response.headers
      .get('content-type')
      ?.includes('text/event-stream');

    // Some servers do not know streams and answer as a whole.
    if (!response.ok || !isStream || !response.body) {
      return readChatJson(provider, response);
    }

    const answer = await read(
      eventsOf(provider, response.body, () => timer.refresh())
    );

    if (!answer) {
      throw new Error(`${provider} broke off its answer.`);
    }

    return answer;
  };

  try {
    return await ask(body).catch((error: unknown) => {
      if (
        bodyWithoutStream &&
        error instanceof AiHttpError &&
        error.param === 'stream'
      ) {
        timer.refresh();

        return ask(bodyWithoutStream);
      }

      throw error;
    });
  } catch (error) {
    throw outOfTime.aborted && !signal?.aborted ?
        noAnswerInTime(provider)
      : error;
  } finally {
    clearTimeout(timer);
  }
}

export const streamChatCompletion = ({
  body,
  ...request
}: Omit<ChatStream, 'read' | 'bodyWithoutStream'>) =>
  streamChat({
    ...request,
    body: { ...body, stream: true },
    // OpenAI streams some models only to organizations it has verified.
    bodyWithoutStream: body,
    read: readCompletion,
  });
