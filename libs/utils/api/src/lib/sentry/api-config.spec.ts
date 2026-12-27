import type {
  ErrorEvent,
  SamplingContext,
  TracesSamplerSamplingContext,
} from '@sentry/core';
import { getApiConfig } from './api-config';

const sample = (context: Partial<SamplingContext>) =>
  getApiConfig().tracesSampler({
    name: 'POST /v1',
    attributes: {},
    inheritOrSampleWith: (rate: number) => rate,
    ...context,
  } as TracesSamplerSamplingContext);

describe('/mcp and its OAuth server', () => {
  it.each([
    [
      '/mcp by the request',
      { normalizedRequest: { url: 'https://api.example/mcp' } },
    ],
    ['/mcp by the span name', { name: 'POST /mcp' }],
    ['/oauth/token', { attributes: { 'url.path': '/oauth/token' } }],
    [
      'the RFC 8414 document',
      {
        attributes: {
          'http.target': '/.well-known/oauth-authorization-server/oauth',
        },
      },
    ],
  ])('never traces %s', (_, context) => {
    expect(sample(context as Partial<SamplingContext>)).toBe(0);
  });

  it('keeps what every server leaves out', () => {
    expect(sample({ name: 'prisma:client:operation' })).toBe(0);
  });

  it('still traces neighbours that only start alike', () => {
    expect(sample({ name: 'POST /mcpx' })).toBe(1);
    expect(sample({ name: 'GET /.well-known/openid-configuration' })).toBe(1);
  });

  const send = (url: string) =>
    getApiConfig().beforeSend({
      exception: { values: [{ type: 'Error', value: 'boom' }] },
      request: {
        url,
        method: 'POST',
        headers: { authorization: 'Bearer secret-token' },
        cookies: { _interaction: 'cookie' },
        data: '{"query":"{ secret }"}',
        query_string: 'code=secret-code',
      },
    } as unknown as ErrorEvent);

  it('drops errors of /mcp, whose tool inputs and outputs must not leave', () => {
    expect(send('https://api.example/mcp')).toBeNull();
  });

  it('keeps errors of the OAuth server without anything of the request but where it went', () => {
    const event = send('https://api.example/oauth/token?code=secret-code');

    expect(event?.request).toEqual({
      url: 'https://api.example/oauth/token',
      method: 'POST',
    });
    expect(JSON.stringify(event)).not.toMatch(/secret/);
  });

  it('leaves every other error as it is', () => {
    expect(send('https://api.example/v1')?.request?.headers).toEqual({
      authorization: 'Bearer secret-token',
    });
  });
});
