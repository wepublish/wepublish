import Anthropic from '@anthropic-ai/sdk';
import { AIProviderType } from '@prisma/client';

import { AiAddressError } from './ai-fetch';
import { AnthropicModelsClient, listChatModels } from './ai-models';
import { AiHttpError, AiUnreachableError } from './http-chat';

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const fetchReturning = (response: Response) =>
  vi.fn<typeof fetch>().mockResolvedValue(response);

const unknownKey = () =>
  jsonResponse({ error: { message: 'Invalid API key provided.' } }, 401);

const openAiModels = (...ids: string[]) =>
  jsonResponse({ object: 'list', data: ids.map(id => ({ id })) });

describe('listChatModels', () => {
  it('asks OpenAI for its models with the key as bearer token and sorts them', async () => {
    const fetchMock = fetchReturning(openAiModels('gpt-b', 'gpt-a'));

    const answer = await listChatModels(
      { type: AIProviderType.OPENAI, apiKey: 'sk-test', url: null },
      fetchMock
    );

    expect(answer).toEqual({
      models: ['gpt-a', 'gpt-b'],
      url: 'https://api.openai.com/v1',
    });
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.openai.com/v1/models');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      headers: { authorization: 'Bearer sk-test' },
    });
  });

  it('asks an OpenAI-compatible service at its own address', async () => {
    const fetchMock = fetchReturning(openAiModels('local'));

    const answer = await listChatModels(
      {
        type: AIProviderType.OPENAI,
        apiKey: 'sk-test',
        url: 'https://llm.example.com/v1/',
      },
      fetchMock
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://llm.example.com/v1/models'
    );
    expect(answer.url).toBe('https://llm.example.com/v1/');
  });

  it('lists what a We.Assist gateway key may use, even when that is nothing', async () => {
    const fetchMock = fetchReturning(openAiModels());

    expect(
      await listChatModels(
        { type: AIProviderType.WE_ASSIST, apiKey: 'sk-gateway-1', url: null },
        fetchMock
      )
    ).toEqual({ models: [], url: 'https://api.ai.wepublish.cloud/v1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('finds the models of a chat.wepublish.cloud key', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(unknownKey())
      .mockResolvedValueOnce(openAiModels('glm-5.3-flash', 'apertus'));

    expect(
      await listChatModels(
        { type: AIProviderType.WE_ASSIST, apiKey: 'sk-chat-models', url: null },
        fetchMock
      )
    ).toEqual({
      models: ['apertus', 'glm-5.3-flash'],
      url: 'https://chat.wepublish.cloud/api',
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      'https://chat.wepublish.cloud/api/models'
    );
  });

  it('reports a key no We.Assist address knows with its status', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(unknownKey())
      .mockResolvedValueOnce(unknownKey());

    const failure = await listChatModels(
      { type: AIProviderType.WE_ASSIST, apiKey: 'sk-unknown', url: null },
      fetchMock
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(AiHttpError);
    expect(failure).toMatchObject({
      status: 401,
      message: 'We.Assist answered 401: Invalid API key provided.',
    });
  });

  it('reports a service that cannot be reached', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('fetch failed'));

    await expect(
      listChatModels(
        {
          type: AIProviderType.OPENAI,
          apiKey: 'sk-test',
          url: 'https://x.test',
        },
        fetchMock
      )
    ).rejects.toBeInstanceOf(AiUnreachableError);
  });

  it.each([
    AIProviderType.OPENAI,
    AIProviderType.GEMINI,
    AIProviderType.ANTHROPIC,
  ])('does not send a %s key into the internal network', async type => {
    await expect(
      listChatModels({ type, apiKey: 'sk-test', url: 'http://127.0.0.1:9' })
    ).rejects.toBeInstanceOf(AiAddressError);
  });

  it('lists the Gemini models that can answer, without their prefix', async () => {
    const fetchMock = fetchReturning(
      jsonResponse({
        models: [
          {
            name: 'models/gemini-pro',
            supportedGenerationMethods: ['generateContent', 'countTokens'],
          },
          {
            name: 'models/embedding-1',
            supportedGenerationMethods: ['embedContent'],
          },
          {
            name: 'models/gemini-flash',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      })
    );

    const answer = await listChatModels(
      { type: AIProviderType.GEMINI, apiKey: 'g-key', url: null },
      fetchMock
    );

    expect(answer.models).toEqual(['gemini-flash', 'gemini-pro']);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000'
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      headers: { 'x-goog-api-key': 'g-key' },
    });
  });

  describe('Claude', () => {
    const clientListing = (result: string[] | Error) => {
      const list = vi.fn(() => ({
        async *[Symbol.asyncIterator]() {
          if (result instanceof Error) {
            throw result;
          }

          for (const id of result) {
            yield { id };
          }
        },
      }));

      return {
        list,
        createClient: vi.fn(
          () => ({ models: { list } }) as unknown as AnthropicModelsClient
        ),
      };
    };

    const claude = {
      type: AIProviderType.ANTHROPIC,
      apiKey: 'sk-ant-test',
      url: null,
    };

    it('lists the models of the account through the SDK', async () => {
      const { createClient } = clientListing([
        'claude-sonnet-5-5',
        'claude-opus-5-5',
      ]);

      expect(await listChatModels(claude, fetch, createClient)).toEqual({
        models: ['claude-opus-5-5', 'claude-sonnet-5-5'],
        url: null,
      });
      expect(createClient).toHaveBeenCalledWith({ apiKey: 'sk-ant-test' });
    });

    it('passes a custom base url on', async () => {
      const { createClient } = clientListing([]);

      await listChatModels(
        { ...claude, url: 'https://proxy.example.com' },
        fetch,
        createClient
      );

      expect(createClient).toHaveBeenCalledWith({
        apiKey: 'sk-ant-test',
        baseURL: 'https://proxy.example.com',
      });
    });

    it('reports a rejected key with its status', async () => {
      const { createClient } = clientListing(
        new Anthropic.AuthenticationError(
          401,
          {
            type: 'error',
            error: {
              type: 'authentication_error',
              message: 'invalid x-api-key',
            },
          },
          'invalid x-api-key',
          new Headers()
        )
      );

      await expect(
        listChatModels(claude, fetch, createClient)
      ).rejects.toMatchObject({
        status: 401,
        message: 'Claude rejected the API key.',
      });
    });

    it('reports when Claude cannot be reached', async () => {
      const { createClient } = clientListing(
        new Anthropic.APIConnectionError({ message: 'Connection error.' })
      );

      await expect(
        listChatModels(claude, fetch, createClient)
      ).rejects.toBeInstanceOf(AiUnreachableError);
    });
  });
});
