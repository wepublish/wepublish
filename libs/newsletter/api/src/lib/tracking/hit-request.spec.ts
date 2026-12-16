import type { IncomingMessage } from 'node:http';
import { hitRequestOf } from './hit-request';

const request = (
  headers: Record<string, string> = {},
  method = 'GET',
  remoteAddress = '10.0.0.5'
) =>
  ({
    method,
    headers,
    socket: { remoteAddress },
  }) as unknown as IncomingMessage;

describe('hitRequestOf', () => {
  it('takes the client address from Cloudflare, else the first forwarded hop, else the socket', () => {
    expect(
      hitRequestOf(
        request({
          'cf-connecting-ip': '85.1.2.3',
          'x-forwarded-for': '9.9.9.9',
        })
      ).ip
    ).toBe('85.1.2.3');
    expect(
      hitRequestOf(request({ 'x-forwarded-for': ' 85.1.2.3 , 10.0.0.1' })).ip
    ).toBe('85.1.2.3');
    expect(hitRequestOf(request()).ip).toBe('10.0.0.5');
  });

  it('passes on the method and the user agent', () => {
    expect(
      hitRequestOf(request({ 'user-agent': 'Thunderbird/128.0' }, 'HEAD'))
    ).toEqual({
      method: 'HEAD',
      ip: '10.0.0.5',
      userAgent: 'Thunderbird/128.0',
    });
    expect(hitRequestOf(request()).userAgent).toBeNull();
    expect(
      hitRequestOf(
        request({
          'user-agent': 'Mozilla/5.0 (KHTML, like Gecko) Safari/605.1',
        })
      ).userAgent
    ).toBe('Mozilla/5.0 (KHTML, like Gecko) Safari/605.1');
  });
});
