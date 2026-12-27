import Anthropic from '@anthropic-ai/sdk';
import { AIProviderType } from '@prisma/client';

import { AiChatConfig, CHAT_REQUEST_TIMEOUT_MS } from './ai-chat.model';
import { AnthropicClient, completeWithAnthropic } from './anthropic-chat';

const config: AiChatConfig = {
  type: AIProviderType.ANTHROPIC,
  apiKey: 'sk-ant-test',
  model: 'claude-opus-5-5',
  url: null,
};

const request = {
  system: 'Du bist ein Korrektor.',
  user: '<text>Hallo</text>',
  jsonSchema: { type: 'object' },
};

const message = (overrides: Record<string, unknown> = {}) => ({
  stop_reason: 'end_turn',
  content: [
    { type: 'thinking', thinking: '' },
    { type: 'text', text: '{"summary":"ok",' },
    { type: 'text', text: '"findings":[]}' },
  ],
  ...overrides,
});

const fakeClient = (result: unknown) => {
  const finalMessage =
    result instanceof Error ?
      vi.fn().mockRejectedValue(result)
    : vi.fn().mockResolvedValue(result);
  const stream = vi.fn().mockReturnValue({ finalMessage });
  const betaStream = vi.fn().mockReturnValue({ finalMessage });
  const client = {
    messages: { stream },
    beta: { messages: { stream: betaStream } },
  } as unknown as AnthropicClient;

  return { client, stream, betaStream };
};

describe('completeWithAnthropic', () => {
  it('builds the client from the stored key and an optional base url', async () => {
    const { client } = fakeClient(message());
    const createClient = vi.fn().mockReturnValue(client);

    await completeWithAnthropic(
      { ...config, url: 'https://proxy.example.com' },
      request,
      createClient
    );

    expect(createClient).toHaveBeenCalledWith({
      apiKey: 'sk-ant-test',
      baseURL: 'https://proxy.example.com',
    });
  });

  it('streams the request with the JSON schema and joins the text blocks', async () => {
    const { client, betaStream } = fakeClient(message());

    const text = await completeWithAnthropic(config, request, () => client);

    expect(text).toBe('{"summary":"ok","findings":[]}');
    expect(betaStream.mock.calls[0][0]).toEqual({
      model: 'claude-opus-5-5',
      max_tokens: 32000,
      system: 'Du bist ein Korrektor.',
      messages: [{ role: 'user', content: '<text>Hallo</text>' }],
      output_config: {
        format: { type: 'json_schema', schema: { type: 'object' } },
      },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
  });

  it.each(['claude-haiku-5-5', 'claude-haiku-4-5', 'claude-opus-4-8'])(
    'sends %s without the refusal fallback, which that model does not take',
    async model => {
      const { client, stream, betaStream } = fakeClient(message());

      await completeWithAnthropic({ ...config, model }, request, () => client);

      expect(betaStream).not.toHaveBeenCalled();
      expect(stream.mock.calls[0][0]).not.toHaveProperty('fallbacks');
    }
  );

  it('sends no fallback through a custom base url', async () => {
    const { client, stream, betaStream } = fakeClient(message());

    await completeWithAnthropic(
      { ...config, url: 'https://proxy.example.com' },
      request,
      () => client
    );

    expect(betaStream).not.toHaveBeenCalled();
    expect(stream).toHaveBeenCalled();
  });

  it.each(['claude-opus-5-5', 'claude-haiku-5-5'])(
    'lets the caller give up on a request to %s',
    async model => {
      const { client, stream, betaStream } = fakeClient(message());
      const controller = new AbortController();
      const { signal } = controller;

      await completeWithAnthropic(
        { ...config, model },
        { ...request, signal },
        () => client
      );

      const [params, options] = [
        ...stream.mock.calls,
        ...betaStream.mock.calls,
      ][0];

      expect(options.signal.aborted).toBe(false);
      controller.abort();
      expect(options.signal.aborted).toBe(true);
      expect(params).not.toHaveProperty('signal');
    }
  );

  it('gives up in time, all attempts of the SDK taken together', async () => {
    const outOfTime = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(outOfTime.signal);
    const stream = vi.fn((_: unknown, { signal }: { signal: AbortSignal }) => ({
      finalMessage: () =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () =>
            reject(new Anthropic.APIUserAbortError())
          )
        ),
    }));
    const client = {
      beta: { messages: { stream } },
    } as unknown as AnthropicClient;

    const answer = completeWithAnthropic(config, request, () => client);
    outOfTime.abort();

    await expect(answer).rejects.toThrow('Claude did not answer in time.');
    expect(timeout).toHaveBeenCalledWith(CHAT_REQUEST_TIMEOUT_MS);
    timeout.mockRestore();
  });

  it('sends nothing into the internal network and says why', async () => {
    await expect(
      completeWithAnthropic({ ...config, url: 'http://127.0.0.1:9' }, request)
    ).rejects.toThrow('has to start with https://');
  });

  it('leaves the output format out without a schema', async () => {
    const { client, betaStream } = fakeClient(message());

    await completeWithAnthropic(
      config,
      { system: 'a', user: 'b' },
      () => client
    );

    expect(betaStream.mock.calls[0][0]).not.toHaveProperty('output_config');
  });

  it('reports a refusal instead of reading its content', async () => {
    const { client } = fakeClient(
      message({
        stop_reason: 'refusal',
        stop_details: { type: 'refusal', category: 'cyber' },
        content: [],
      })
    );

    await expect(
      completeWithAnthropic(config, request, () => client)
    ).rejects.toThrow('Claude declined the request (cyber).');
  });

  it('reports an answer that hit the token limit', async () => {
    const { client } = fakeClient(message({ stop_reason: 'max_tokens' }));

    await expect(
      completeWithAnthropic(config, request, () => client)
    ).rejects.toThrow('Claude ran out of output tokens before it finished.');
  });

  it('reports an answer without text', async () => {
    const { client } = fakeClient(message({ content: [] }));

    await expect(
      completeWithAnthropic(config, request, () => client)
    ).rejects.toThrow('Claude returned no text.');
  });

  it('names a rejected API key', async () => {
    const { client } = fakeClient(
      new Anthropic.AuthenticationError(
        401,
        { type: 'error' },
        'invalid x-api-key',
        new Headers()
      )
    );

    await expect(
      completeWithAnthropic(config, request, () => client)
    ).rejects.toThrow('Claude rejected the API key.');
  });

  it('names a rate limit', async () => {
    const { client } = fakeClient(
      new Anthropic.RateLimitError(
        429,
        { type: 'error' },
        'rate limited',
        new Headers()
      )
    );

    await expect(
      completeWithAnthropic(config, request, () => client)
    ).rejects.toThrow('Claude is rate limited, try again later.');
  });

  it('names an unknown model', async () => {
    const { client } = fakeClient(
      new Anthropic.NotFoundError(
        404,
        { type: 'error' },
        'model: nope',
        new Headers()
      )
    );

    await expect(
      completeWithAnthropic({ ...config, model: 'nope' }, request, () => client)
    ).rejects.toThrow('Claude does not know the model "nope".');
  });

  it('passes on the message of any other API error, which carries the status', async () => {
    const { client } = fakeClient(
      new Anthropic.InternalServerError(
        529,
        { type: 'error', error: { type: 'overloaded_error' } },
        'Overloaded',
        new Headers()
      )
    );

    await expect(
      completeWithAnthropic(config, request, () => client)
    ).rejects.toThrow(/^Claude failed: 529 .*overloaded_error/);
  });
});
