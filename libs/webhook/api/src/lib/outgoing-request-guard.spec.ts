import {
  assertAllowedUrl,
  isPublicAddress,
  OutgoingRequestRefusedError,
  privateTargetsAllowed,
  resolveTarget,
} from './outgoing-request-guard';

const strict = { allowPrivateTargets: false };

describe('isPublicAddress', () => {
  it.each([
    ['private 10/8', '10.0.0.1'],
    ['private 172.16/12', '172.16.0.1'],
    ['private 192.168/16', '192.168.1.1'],
    ['loopback', '127.0.0.1'],
    ['IPv6 loopback', '::1'],
    ['link-local', '169.254.1.1'],
    ['IPv6 link-local', 'fe80::1'],
    ['the cloud metadata address', '169.254.169.254'],
    ['the IPv6 cloud metadata address', 'fd00:ec2::254'],
    ['carrier-grade NAT', '100.64.0.1'],
    ['IPv6 unique local', 'fc00::1'],
    ['IPv4-mapped IPv6 of a private address', '::ffff:10.0.0.1'],
    ['IPv4-mapped IPv6 of a public address', '::ffff:8.8.8.8'],
    ['NAT64', '64:ff9b::a00:1'],
    ['unspecified', '0.0.0.0'],
    ['IPv6 unspecified', '::'],
    ['multicast', '224.0.0.1'],
    ['broadcast', '255.255.255.255'],
    ['something that is no address', 'localhost'],
  ])('refuses %s (%s)', (_, address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '2606:4700:4700::1111'])('accepts %s', address => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe('assertAllowedUrl', () => {
  it.each([
    'https://hooks.example.com/in',
    'https://hooks.example.com:443/in?a=1',
    'https://hooks.example.com:8443/in',
  ])('accepts %s', url => {
    expect(assertAllowedUrl(url, strict).href).toBe(new URL(url).href);
  });

  it.each([
    ['plain http', 'http://hooks.example.com/in'],
    ['another scheme', 'ftp://hooks.example.com/in'],
    ['a port other than 443 and 8443', 'https://hooks.example.com:8080/in'],
    ['credentials in the URL', 'https://user:pass@hooks.example.com/in'],
    ['a user name in the URL', 'https://user@hooks.example.com/in'],
    ['something that is no URL', 'hooks.example.com/in'],
  ])('refuses %s', (_, url) => {
    expect(() => assertAllowedUrl(url, strict)).toThrow(
      OutgoingRequestRefusedError
    );
  });

  it('lets a local receiver through when the guard is relaxed', () => {
    expect(
      assertAllowedUrl('http://127.0.0.1:3999/in', {
        allowPrivateTargets: true,
      }).port
    ).toBe('3999');
  });

  it('still refuses credentials when the guard is relaxed', () => {
    expect(() =>
      assertAllowedUrl('http://user:pass@127.0.0.1/in', {
        allowPrivateTargets: true,
      })
    ).toThrow(OutgoingRequestRefusedError);
  });
});

describe('resolveTarget', () => {
  it('returns the checked address the request has to connect to', async () => {
    const lookup = vi
      .fn()
      .mockResolvedValue([{ address: '8.8.8.8', family: 4 }]);

    await expect(
      resolveTarget('https://hooks.example.com/in', { ...strict, lookup })
    ).resolves.toMatchObject({ address: '8.8.8.8', family: 4 });
    expect(lookup).toHaveBeenCalledWith('hooks.example.com');
  });

  it('refuses a host that resolves to a private address', async () => {
    const lookup = vi
      .fn()
      .mockResolvedValue([{ address: '10.0.0.5', family: 4 }]);

    await expect(
      resolveTarget('https://intranet.example.com/in', { ...strict, lookup })
    ).rejects.toThrow(OutgoingRequestRefusedError);
  });

  // A name with one public and one private answer could be steered to the
  // private one on a later connect, so every answer has to be public.
  it('refuses a host whose second DNS answer is private', async () => {
    const lookup = vi.fn().mockResolvedValue([
      { address: '8.8.8.8', family: 4 },
      { address: '192.168.1.10', family: 4 },
    ]);

    await expect(
      resolveTarget('https://rebind.example.com/in', { ...strict, lookup })
    ).rejects.toThrow(OutgoingRequestRefusedError);
  });

  it('refuses a host that does not resolve', async () => {
    const lookup = vi.fn().mockResolvedValue([]);

    await expect(
      resolveTarget('https://nowhere.example.com/in', { ...strict, lookup })
    ).rejects.toThrow(OutgoingRequestRefusedError);
  });

  it.each(['https://127.0.0.1/in', 'https://[::1]/in', 'https://10.1.2.3/in'])(
    'refuses the literal address in %s without asking DNS',
    async url => {
      const lookup = vi.fn();

      await expect(resolveTarget(url, { ...strict, lookup })).rejects.toThrow(
        OutgoingRequestRefusedError
      );
      expect(lookup).not.toHaveBeenCalled();
    }
  );

  it('accepts a literal public address', async () => {
    await expect(
      resolveTarget('https://8.8.8.8/in', { ...strict, lookup: vi.fn() })
    ).resolves.toMatchObject({ address: '8.8.8.8', family: 4 });
  });

  it('skips the address check when the guard is relaxed', async () => {
    await expect(
      resolveTarget('http://127.0.0.1:3999/in', {
        allowPrivateTargets: true,
        lookup: vi.fn(),
      })
    ).resolves.toMatchObject({ address: '127.0.0.1', family: 4 });
  });
});

describe('privateTargetsAllowed', () => {
  it.each(['local', 'review', 'development'])(
    'can be switched on in the %s environment',
    APP_ENVIRONMENT => {
      expect(
        privateTargetsAllowed({
          APP_ENVIRONMENT,
          WEBHOOK_ALLOW_PRIVATE_TARGETS: 'true',
        })
      ).toBe(true);
    }
  );

  it.each(['production', 'staging', undefined])(
    'stays off in the %s environment even when switched on',
    APP_ENVIRONMENT => {
      expect(
        privateTargetsAllowed({
          APP_ENVIRONMENT,
          WEBHOOK_ALLOW_PRIVATE_TARGETS: 'true',
        })
      ).toBe(false);
    }
  );

  it('is off unless switched on', () => {
    expect(privateTargetsAllowed({ APP_ENVIRONMENT: 'local' })).toBe(false);
    expect(
      privateTargetsAllowed({
        APP_ENVIRONMENT: 'local',
        WEBHOOK_ALLOW_PRIVATE_TARGETS: '1',
      })
    ).toBe(false);
  });
});
