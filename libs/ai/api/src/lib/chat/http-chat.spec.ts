import { AIProviderType } from '@prisma/client';

import { AiChatConfig } from './ai-chat.model';
import { completeWithGemini } from './gemini-chat';
import { completeWithOpenAi } from './openai-chat';

const request = {
  system: 'Du bist ein Korrektor.',
  user: '<text>Hallo</text>',
  jsonSchema: { type: 'object' },
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const fetchReturning = (response: Response) =>
  vi.fn<typeof fetch>().mockResolvedValue(response);

const sentBody = (fetchMock: ReturnType<typeof fetchReturning>) =>
  JSON.parse(String(fetchMock.mock.calls[0][1]?.body));

describe('completeWithOpenAi', () => {
  const openAi: AiChatConfig = {
    type: AIProviderType.OPENAI,
    apiKey: 'sk-test',
    model: 'gpt-test',
    url: null,
  };

  const completion = (content: string | null, extra = {}) => ({
    choices: [{ finish_reason: 'stop', message: { content }, ...extra }],
  });

  it('posts a chat completion to OpenAI in JSON mode', async () => {
    const fetchMock = fetchReturning(jsonResponse(completion('{"a":1}')));

    const text = await completeWithOpenAi(openAi, request, fetchMock);

    expect(text).toBe('{"a":1}');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.openai.com/v1/chat/completions'
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: {
        authorization: 'Bearer sk-test',
        'content-type': 'application/json',
      },
    });
    expect(sentBody(fetchMock)).toEqual({
      model: 'gpt-test',
      messages: [
        { role: 'system', content: 'Du bist ein Korrektor.' },
        { role: 'user', content: '<text>Hallo</text>' },
      ],
      response_format: { type: 'json_object' },
      stream: true,
    });
  });

  it('uses a custom base url for OpenAI-compatible servers', async () => {
    const fetchMock = fetchReturning(jsonResponse(completion('{}')));

    await completeWithOpenAi(
      { ...openAi, url: 'https://llm.example.com/v1/' },
      request,
      fetchMock
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://llm.example.com/v1/chat/completions'
    );
  });

  it('posts to the We.Assist gateway without a response format', async () => {
    const fetchMock = fetchReturning(jsonResponse(completion('{}')));

    await completeWithOpenAi(
      {
        type: AIProviderType.WE_ASSIST,
        apiKey: 'sk-virtual',
        model: 'redaktion',
        url: null,
      },
      request,
      fetchMock
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.ai.wepublish.cloud/v1/chat/completions'
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: { authorization: 'Bearer sk-virtual' },
    });
    expect(sentBody(fetchMock)).toEqual({
      model: 'redaktion',
      messages: [
        { role: 'system', content: 'Du bist ein Korrektor.' },
        { role: 'user', content: '<text>Hallo</text>' },
      ],
      stream: true,
    });
  });

  it('reaches We.Assist at another address when one is set', async () => {
    const fetchMock = fetchReturning(jsonResponse(completion('{}')));

    await completeWithOpenAi(
      {
        type: AIProviderType.WE_ASSIST,
        apiKey: 'sk-virtual',
        model: 'redaktion',
        url: 'https://gateway.example.com/v1/',
      },
      request,
      fetchMock
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://gateway.example.com/v1/chat/completions'
    );
  });

  describe('We.Assist without a url', () => {
    const unknownKey = () =>
      jsonResponse(
        {
          error: { message: 'Authentication Error, Invalid API key provided.' },
        },
        401
      );
    const weAssist = (apiKey: string): AiChatConfig => ({
      type: AIProviderType.WE_ASSIST,
      apiKey,
      model: 'glm-5.3-flash',
      url: null,
    });

    it('takes a key of chat.wepublish.cloud when the gateway does not know it', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(unknownKey())
        .mockResolvedValueOnce(jsonResponse(completion('{"a":1}')));

      const text = await completeWithOpenAi(
        weAssist('sk-chat-key-1'),
        request,
        fetchMock
      );

      expect(text).toBe('{"a":1}');
      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        'https://api.ai.wepublish.cloud/v1/chat/completions',
        'https://chat.wepublish.cloud/api/chat/completions',
      ]);
      expect(fetchMock.mock.calls[1][1]).toMatchObject({
        headers: { authorization: 'Bearer sk-chat-key-1' },
      });
    });

    it('goes straight to the address that took the key the next time', async () => {
      const first = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(unknownKey())
        .mockResolvedValueOnce(jsonResponse(completion('{}')));
      const second = fetchReturning(jsonResponse(completion('{}')));

      await completeWithOpenAi(weAssist('sk-chat-key-2'), request, first);
      await completeWithOpenAi(weAssist('sk-chat-key-2'), request, second);

      expect(second.mock.calls.map(([url]) => url)).toEqual([
        'https://chat.wepublish.cloud/api/chat/completions',
      ]);
    });

    it('reports the answer of the gateway when neither address takes the key', async () => {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(unknownKey())
        .mockResolvedValueOnce(jsonResponse({ detail: 'Unauthorized' }, 401));

      await expect(
        completeWithOpenAi(weAssist('sk-nobody-knows'), request, fetchMock)
      ).rejects.toThrow(
        'We.Assist answered 401: Authentication Error, Invalid API key provided.'
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('does not try another address for a failure that is not about the key', async () => {
      const fetchMock = fetchReturning(
        jsonResponse({ error: { message: 'model not available' } }, 403)
      );

      await expect(
        completeWithOpenAi(weAssist('sk-gateway-key'), request, fetchMock)
      ).rejects.toThrow('We.Assist answered 403: model not available');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('stays at the address of the integration when it has one', async () => {
      const fetchMock = fetchReturning(unknownKey());

      await expect(
        completeWithOpenAi(
          {
            ...weAssist('sk-chat-key-3'),
            url: 'https://gateway.example.com/v1',
          },
          request,
          fetchMock
        )
      ).rejects.toThrow('We.Assist answered 401');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('asks OpenAI once, whatever it answers', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({ error: { message: 'Incorrect API key provided' } }, 401)
    );

    await expect(
      completeWithOpenAi(openAi, request, fetchMock)
    ).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports the error message of a failed request', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({ error: { message: 'Incorrect API key provided' } }, 401)
    );

    await expect(
      completeWithOpenAi(openAi, request, fetchMock)
    ).rejects.toThrow('OpenAI answered 401: Incorrect API key provided');
  });

  it('reports a failed request whose body is not JSON', async () => {
    const fetchMock = fetchReturning(
      new Response('Bad Gateway', { status: 502 })
    );

    await expect(
      completeWithOpenAi(
        { ...openAi, type: AIProviderType.WE_ASSIST, url: 'https://x.test' },
        request,
        fetchMock
      )
    ).rejects.toThrow('We.Assist answered 502: Bad Gateway');
  });

  it('reports a refusal', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({
        choices: [
          {
            finish_reason: 'stop',
            message: { content: null, refusal: 'I cannot help with that.' },
          },
        ],
      })
    );

    await expect(
      completeWithOpenAi(openAi, request, fetchMock)
    ).rejects.toThrow('OpenAI declined the request: I cannot help with that.');
  });

  it('reports an answer that hit the token limit', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({
        choices: [{ finish_reason: 'length', message: { content: '{"a"' } }],
      })
    );

    await expect(
      completeWithOpenAi(openAi, request, fetchMock)
    ).rejects.toThrow('OpenAI ran out of output tokens before it finished.');
  });

  it('reports an answer without text', async () => {
    await expect(
      completeWithOpenAi(
        openAi,
        request,
        fetchReturning(jsonResponse({ choices: [] }))
      )
    ).rejects.toThrow('OpenAI returned no text.');
  });
});

const hangingFetch = () =>
  vi.fn<typeof fetch>().mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason)
        );
      })
  );

describe('giving up on a request', () => {
  it.each([
    [AIProviderType.OPENAI, completeWithOpenAi],
    [AIProviderType.WE_ASSIST, completeWithOpenAi],
    [AIProviderType.GEMINI, completeWithGemini],
  ])('ends the open request to %s', async (type, complete) => {
    const controller = new AbortController();
    const fetchMock = hangingFetch();
    const answer = complete(
      { type, apiKey: 'key', model: 'm', url: 'https://x.test' },
      { ...request, signal: controller.signal },
      fetchMock
    );

    controller.abort(new Error('stopped'));

    await expect(answer).rejects.toThrow('stopped');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('completeWithGemini', () => {
  it('says so when no answer comes in time', async () => {
    const outOfTime = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(outOfTime.signal);
    const answer = completeWithGemini(
      { type: AIProviderType.GEMINI, apiKey: 'key', model: 'm', url: null },
      request,
      hangingFetch()
    );

    outOfTime.abort();

    await expect(answer).rejects.toThrow('Gemini did not answer in time.');
    timeout.mockRestore();
  });

  const gemini: AiChatConfig = {
    type: AIProviderType.GEMINI,
    apiKey: 'g-key',
    model: 'gemini-test',
    url: null,
  };

  const candidates = (texts: string[], extra = {}) => ({
    candidates: [
      {
        finishReason: 'STOP',
        content: { parts: texts.map(text => ({ text })) },
        ...extra,
      },
    ],
  });

  it('posts generateContent with the key in a header and asks for JSON', async () => {
    const fetchMock = fetchReturning(jsonResponse(candidates(['{"a":', '1}'])));

    const text = await completeWithGemini(gemini, request, fetchMock);

    expect(text).toBe('{"a":1}');
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:streamGenerateContent?alt=sse'
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      headers: {
        'x-goog-api-key': 'g-key',
        'content-type': 'application/json',
      },
    });
    expect(sentBody(fetchMock)).toEqual({
      systemInstruction: { parts: [{ text: 'Du bist ein Korrektor.' }] },
      contents: [{ role: 'user', parts: [{ text: '<text>Hallo</text>' }] }],
      generationConfig: { responseMimeType: 'application/json' },
    });
  });

  it('leaves thoughts out of the answer', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [{ text: 'thinking…', thought: true }, { text: '{}' }],
            },
          },
        ],
      })
    );

    expect(await completeWithGemini(gemini, request, fetchMock)).toBe('{}');
  });

  it('reports the error message of a failed request', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({ error: { message: 'API key not valid' } }, 400)
    );

    await expect(
      completeWithGemini(gemini, request, fetchMock)
    ).rejects.toThrow('Gemini answered 400: API key not valid');
  });

  it('reports a blocked prompt', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({ promptFeedback: { blockReason: 'SAFETY' } })
    );

    await expect(
      completeWithGemini(gemini, request, fetchMock)
    ).rejects.toThrow('Gemini declined the request (SAFETY).');
  });

  it('reports an answer that hit the token limit', async () => {
    const fetchMock = fetchReturning(
      jsonResponse(candidates(['{"a"'], { finishReason: 'MAX_TOKENS' }))
    );

    await expect(
      completeWithGemini(gemini, request, fetchMock)
    ).rejects.toThrow('Gemini ran out of output tokens before it finished.');
  });

  it('reports an answer without text', async () => {
    await expect(
      completeWithGemini(
        gemini,
        request,
        fetchReturning(jsonResponse({ candidates: [] }))
      )
    ).rejects.toThrow('Gemini returned no text.');
  });
});
