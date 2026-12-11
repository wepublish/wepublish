import { assertPublicImageUrl, downloadImage } from './puck-ai-image-url';

const resolvesTo =
  (...addresses: string[]) =>
  async () =>
    addresses.map(address => ({
      address,
      family: address.includes(':') ? 6 : 4,
    }));

describe('assertPublicImageUrl', () => {
  it('accepts an image on a public host', async () => {
    await expect(
      assertPublicImageUrl(
        'https://images.example.com/a.jpg',
        resolvesTo('93.184.216.34')
      )
    ).resolves.toBeUndefined();
  });

  it.each(['ftp://example.com/a.jpg', 'file:///etc/passwd', 'not a url'])(
    'refuses %s',
    async url => {
      await expect(
        assertPublicImageUrl(url, resolvesTo('93.184.216.34'))
      ).rejects.toThrow();
    }
  );

  it.each([
    '127.0.0.1',
    '10.0.0.5',
    '172.16.3.4',
    '192.168.1.10',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ])('refuses a host that resolves to %s', async address => {
    await expect(
      assertPublicImageUrl(
        'https://sneaky.example.com/a.jpg',
        resolvesTo(address)
      )
    ).rejects.toThrow();
  });

  it('refuses a host when any of its addresses is private', async () => {
    await expect(
      assertPublicImageUrl(
        'https://sneaky.example.com/a.jpg',
        resolvesTo('93.184.216.34', '10.0.0.1')
      )
    ).rejects.toThrow();
  });
});

describe('downloadImage', () => {
  const publicHost = resolvesTo('93.184.216.34');

  const image = (body = 'jpeg', type = 'image/jpeg') =>
    new Response(body, { status: 200, headers: { 'content-type': type } });

  it('downloads an image and names it after the URL', async () => {
    const fetchImpl = vi.fn(async () => image());

    const upload = await downloadImage(
      'https://images.example.com/path/photo.jpg?w=2',
      { resolve: publicHost, fetchImpl }
    );

    expect(upload.filename).toBe('photo.jpg');
    expect(upload.mimetype).toBe('image/jpeg');
    expect(upload.arrayBuffer.byteLength).toBe(4);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://images.example.com/path/photo.jpg?w=2',
      expect.objectContaining({ redirect: 'manual' })
    );
  });

  it('checks every address it is redirected to', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://internal.example.com/secret' },
        })
    );
    const resolve = vi.fn(async (hostname: string) => [
      {
        address:
          hostname === 'internal.example.com' ? '10.0.0.1' : '93.184.216.34',
        family: 4,
      },
    ]);

    await expect(
      downloadImage('https://images.example.com/a.jpg', { resolve, fetchImpl })
    ).rejects.toThrow('public addresses');
  });

  it('refuses something that is no image', async () => {
    await expect(
      downloadImage('https://example.com/page', {
        resolve: publicHost,
        fetchImpl: async () => image('<html>', 'text/html'),
      })
    ).rejects.toThrow('not an image');
  });

  it('refuses an image that is too large', async () => {
    await expect(
      downloadImage('https://example.com/huge.jpg', {
        resolve: publicHost,
        fetchImpl: async () => image('x'.repeat(32)),
        maxBytes: 16,
      })
    ).rejects.toThrow('too large');
  });
});
