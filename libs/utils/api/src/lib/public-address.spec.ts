import { lookup as dnsLookup } from 'node:dns';

import {
  createPublicLookup,
  isNotPublicAddressError,
  isPublicAddress,
  isPublicHost,
} from './public-address';

const lookupAnswering = (...addresses: string[]) =>
  ((
    _host: string,
    _options: unknown,
    callback: (error: null, addresses: unknown[]) => void
  ) =>
    callback(
      null,
      addresses.map(address => ({
        address,
        family: address.includes(':') ? 6 : 4,
      }))
    )) as unknown as typeof dnsLookup;

const resolve = (lookup: typeof dnsLookup, all = false) =>
  new Promise((done, fail) =>
    createPublicLookup(lookup)(
      'example.org',
      { all },
      (error, address, family) =>
        error ? fail(error) : done(all ? address : { address, family })
    )
  );

describe('isPublicAddress', () => {
  it.each(['10.1.2.3', '127.0.0.1', '169.254.169.254', '::1', 'fd12::1', ''])(
    'refuses "%s"',
    address => {
      expect(isPublicAddress(address)).toBe(false);
    }
  );

  it.each(['8.8.8.8', '2a00:1450:400a::1'])('takes %s', address => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe('isPublicHost', () => {
  it.each([
    '127.0.0.1',
    '[::1]',
    '[::ffff:169.254.169.254]',
    'localhost',
    'redis',
    'media.svc.cluster.local',
    'metadata.google.internal.',
  ])('refuses %s', host => {
    expect(isPublicHost(host)).toBe(false);
  });

  it.each(['example.org', '8.8.8.8', '[2a00:1450:400a::1]'])(
    'takes %s',
    host => {
      expect(isPublicHost(host)).toBe(true);
    }
  );
});

describe('createPublicLookup', () => {
  it('passes a public address on', async () => {
    await expect(resolve(lookupAnswering('8.8.8.8'))).resolves.toEqual({
      address: '8.8.8.8',
      family: 4,
    });
    await expect(resolve(lookupAnswering('8.8.8.8'), true)).resolves.toEqual([
      { address: '8.8.8.8', family: 4 },
    ]);
  });

  it('refuses a name as soon as one of its addresses is internal', async () => {
    const refusal = await resolve(lookupAnswering('8.8.8.8', '10.0.0.5')).catch(
      error => error
    );

    expect(isNotPublicAddressError(refusal)).toBe(true);
    expect(
      isNotPublicAddressError(new TypeError('failed', { cause: refusal }))
    ).toBe(true);
    expect(isNotPublicAddressError(new Error('something else'))).toBe(false);
  });
});
