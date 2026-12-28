import { AIProviderType } from '@prisma/client';

import {
  AiChatConfig,
  CHAT_REQUEST_TIMEOUT_MS,
  CHAT_SILENCE_TIMEOUT_MS,
} from './ai-chat.model';
import { completeWithGemini } from './gemini-chat';
import { completeWithOpenAi } from './openai-chat';

const weAssist: AiChatConfig = {
  type: AIProviderType.WE_ASSIST,
  apiKey: 'sk-virtual',
  model: 'glm-5.3-flash',
  url: 'https://gateway.example.com/v1',
};

const request = { system: 'Du bist ein Korrektor.', user: 'Hallo' };

const event = (payload: unknown) => `data: ${JSON.stringify(payload)}\n\n`;

const delta = (content: string, extra = {}) =>
  event({ choices: [{ delta: { content }, finish_reason: null, ...extra }] });

const finished = (reason = 'stop') =>
  event({ choices: [{ delta: {}, finish_reason: reason }] });

const DONE = 'data: [DONE]\n\n';

const streamed = (body: BodyInit) =>
  new Response(body, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8' },
  });

const bytes = (...parts: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      parts.forEach(part => controller.enqueue(part));
      controller.close();
    },
  });

const answering = (response: Response) =>
  vi.fn<typeof fetch>().mockResolvedValue(response);

/** A connection the test writes to, and that ends as fetch ends one. */
const openConnection = () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      stream = controller;
    },
  });
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockImplementation(async (_url, init) => {
      init?.signal?.addEventListener('abort', () =>
        stream.error(init.signal?.reason)
      );

      return streamed(body);
    });

  return {
    fetchMock,
    send: (text: string) => stream.enqueue(new TextEncoder().encode(text)),
    close: () => stream.close(),
  };
};

describe('a streamed chat completion', () => {
  it('asks for a stream and puts the pieces together', async () => {
    const fetchMock = answering(
      streamed(
        event({ choices: [{ delta: { role: 'assistant', content: '' } }] }) +
          event({ choices: [{ delta: { reasoning_content: 'Hm.' } }] }) +
          delta('{"a"') +
          ': keep-alive\n\n' +
          'data:\n\n' +
          delta(':1}') +
          finished() +
          event({ choices: [], usage: { total_tokens: 3 } }) +
          DONE
      )
    );

    expect(await completeWithOpenAi(weAssist, request, fetchMock)).toBe(
      '{"a":1}'
    );
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      stream: true,
    });
  });

  it('reads events and characters that are cut in two', async () => {
    const whole = new TextEncoder().encode(
      (delta('Prüfung') + finished() + DONE).replaceAll('\n', '\r\n')
    );
    const inUmlaut = whole.indexOf(0xc3) + 1;

    expect(
      await completeWithOpenAi(
        weAssist,
        request,
        answering(
          streamed(
            bytes(
              whole.slice(0, 3),
              whole.slice(3, inUmlaut),
              whole.slice(inUmlaut)
            )
          )
        )
      )
    ).toBe('Prüfung');
  });

  it('reports what went wrong in the middle of the answer', async () => {
    await expect(
      completeWithOpenAi(
        weAssist,
        request,
        answering(
          streamed(delta('{') + event({ error: { message: 'overloaded' } }))
        )
      )
    ).rejects.toThrow('We.Assist failed: overloaded');
  });

  it('does not take half an answer for a whole one', async () => {
    await expect(
      completeWithOpenAi(
        weAssist,
        request,
        answering(streamed(delta('{"a":1}')))
      )
    ).rejects.toThrow('We.Assist broke off its answer.');
  });

  it('reports a refusal and the token limit', async () => {
    await expect(
      completeWithOpenAi(
        weAssist,
        request,
        answering(
          streamed(
            event({ choices: [{ delta: { refusal: 'I can' } }] }) +
              event({ choices: [{ delta: { refusal: 'not.' } }] }) +
              finished()
          )
        )
      )
    ).rejects.toThrow('We.Assist declined the request: I cannot.');

    await expect(
      completeWithOpenAi(
        weAssist,
        request,
        answering(streamed(delta('{') + finished('length')))
      )
    ).rejects.toThrow('ran out of output tokens');
  });

  it('asks for the whole answer when the account may not stream the model', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json(
          {
            error: {
              message: 'Your organization must be verified to stream this.',
              param: 'stream',
              code: 'unsupported_value',
            },
          },
          { status: 400 }
        )
      )
      .mockResolvedValueOnce(
        Response.json({ choices: [{ message: { content: '{"a":1}' } }] })
      );

    expect(await completeWithOpenAi(weAssist, request, fetchMock)).toBe(
      '{"a":1}'
    );
    expect(
      fetchMock.mock.calls.map(
        ([, init]) => JSON.parse(String(init?.body)).stream
      )
    ).toEqual([true, undefined]);
  });

  it('does not ask again when something else is wrong with the request', async () => {
    const fetchMock = answering(
      Response.json(
        { error: { message: 'Unknown model', param: 'model' } },
        { status: 400 }
      )
    );

    await expect(
      completeWithOpenAi(weAssist, request, fetchMock)
    ).rejects.toThrow('We.Assist answered 400: Unknown model');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe('of Gemini', () => {
    const gemini: AiChatConfig = {
      type: AIProviderType.GEMINI,
      apiKey: 'g-key',
      model: 'gemini-test',
      url: null,
    };
    const part = (text: string, extra = {}) =>
      event({ candidates: [{ content: { parts: [{ text, ...extra }] } }] });
    const ended = (finishReason: string) =>
      event({ candidates: [{ finishReason }] });
    const answered = (...events: string[]) =>
      completeWithGemini(gemini, request, answering(streamed(events.join(''))));

    it('puts the pieces together and leaves the thoughts out', async () => {
      await expect(
        answered(
          part('Hm.', { thought: true }),
          part('{"a"'),
          part(':1}'),
          ended('STOP')
        )
      ).resolves.toBe('{"a":1}');
    });

    it('says why there is no whole answer', async () => {
      await expect(answered(part('{"a"'))).rejects.toThrow(
        'Gemini broke off its answer.'
      );
      await expect(
        answered(part('{"a"'), ended('MAX_TOKENS'))
      ).rejects.toThrow('Gemini ran out of output tokens');
      await expect(
        answered(event({ promptFeedback: { blockReason: 'SAFETY' } }))
      ).rejects.toThrow('Gemini declined the request (SAFETY).');
      await expect(
        answered(part('{'), event({ error: { message: 'overloaded' } }))
      ).rejects.toThrow('Gemini failed: overloaded');
    });
  });

  describe('waiting', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('waits as long as the model keeps writing', async () => {
      const { fetchMock, send, close } = openConnection();
      const answer = completeWithOpenAi(weAssist, request, fetchMock);

      for (const piece of ['a', 'b', 'c']) {
        await vi.advanceTimersByTimeAsync(CHAT_SILENCE_TIMEOUT_MS - 1000);
        send(delta(piece));
      }

      send(finished() + DONE);
      close();

      expect(await answer).toBe('abc');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('gives up once the model has gone silent', async () => {
      const { fetchMock, send } = openConnection();
      const answer = completeWithOpenAi(weAssist, request, fetchMock);
      const failure = expect(answer).rejects.toThrow(
        'We.Assist did not answer in time.'
      );

      await vi.advanceTimersByTimeAsync(1000);
      send(delta('a'));
      await vi.advanceTimersByTimeAsync(CHAT_SILENCE_TIMEOUT_MS + 1000);

      await failure;
    });

    it('gives up in the end, even when the model never stops', async () => {
      const outOfTime = new AbortController();
      const timeout = vi
        .spyOn(AbortSignal, 'timeout')
        .mockReturnValue(outOfTime.signal);
      const { fetchMock, send } = openConnection();
      const answer = completeWithOpenAi(weAssist, request, fetchMock);
      const failure = expect(answer).rejects.toThrow(
        'We.Assist did not answer in time.'
      );

      await vi.advanceTimersByTimeAsync(1000);
      send(delta('a'));
      outOfTime.abort();

      await failure;
      expect(timeout).toHaveBeenCalledWith(CHAT_REQUEST_TIMEOUT_MS);
    });

    it('ends in the middle of the answer when it is stopped', async () => {
      const controller = new AbortController();
      const { fetchMock, send } = openConnection();
      const answer = completeWithOpenAi(
        weAssist,
        { ...request, signal: controller.signal },
        fetchMock
      );
      const failure = expect(answer).rejects.toThrow('stopped');

      await vi.advanceTimersByTimeAsync(1000);
      send(delta('a'));
      controller.abort(new Error('stopped'));

      await failure;
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
