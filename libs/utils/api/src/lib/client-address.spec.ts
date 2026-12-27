import { clientAddress } from './client-address';

describe('clientAddress', () => {
  const request = (
    headers: Record<string, string>,
    remoteAddress = '10.0.0.1'
  ) =>
    ({ headers, socket: { remoteAddress } }) as unknown as Parameters<
      typeof clientAddress
    >[0];

  it('takes the address Cloudflare saw when the request came from Cloudflare', () => {
    expect(
      clientAddress(
        request({
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': '198.51.100.1, 162.158.1.1',
        })
      )
    ).toBe('203.0.113.7');
    expect(
      clientAddress(
        request({ 'cf-connecting-ip': '2001:db8::7' }, '2606:4700:10::6814:1')
      )
    ).toBe('2001:db8::7');
  });

  it('ignores a Cloudflare header that did not come through Cloudflare', () => {
    expect(
      clientAddress(
        request({
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': '198.51.100.9',
        })
      )
    ).toBe('198.51.100.9');
    expect(clientAddress(request({ 'cf-connecting-ip': '203.0.113.7' }))).toBe(
      '10.0.0.1'
    );
  });

  it('ignores header values that are no address', () => {
    expect(
      clientAddress(
        request({
          'cf-connecting-ip': 'x'.repeat(5000),
          'x-forwarded-for': '162.158.1.1',
        })
      )
    ).toBe('162.158.1.1');
    expect(clientAddress(request({ 'x-forwarded-for': 'garbage' }))).toBe(
      '10.0.0.1'
    );
  });

  it('takes the last X-Forwarded-For entry, the one the proxy appended', () => {
    expect(
      clientAddress(request({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }))
    ).toBe('203.0.113.7');
    expect(
      clientAddress(request({ 'x-forwarded-for': '2.2.2.2,203.0.113.7' }))
    ).toBe('203.0.113.7');
  });

  it('falls back to the socket', () => {
    expect(clientAddress(request({}))).toBe('10.0.0.1');
  });
});
