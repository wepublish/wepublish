import { isPublicAddress } from '@wepublish/utils/api';
import { lookup } from 'node:dns';
import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import { AddressInfo } from 'node:net';
import { createPublicImageFetch, fetchPublicImage } from './fetch-public-image';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('isPublicAddress', () => {
  it.each([
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.0.0.1',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:8.8.8.8',
    '64:ff9b::a00:1',
    '2001:db8::1',
    '2001::1',
    '2002:7f00:1::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    'not-an-address',
    '',
  ])('%s is not', address => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['8.8.8.8', '172.15.0.1', '172.32.0.1', '2a00:1450:400a::1'])(
    '%s is',
    address => {
      expect(isPublicAddress(address)).toBe(true);
    }
  );
});

describe('fetchPublicImage', () => {
  it.each([
    ['http://example.org/a.png', /https/],
    ['ftp://example.org/a.png', /https/],
    ['file:///etc/passwd', /https/],
    ['data:image/png;base64,AAAA', /https/],
    ['not a link', /https/],
    ['https://user:secret@example.org/a.png', /user name|password/],
    ['https://example.org:8443/a.png', /port/],
    ['https://127.0.0.1/a.png', /public internet/],
    ['https://2130706433/a.png', /public internet/],
    ['https://0x7f.1/a.png', /public internet/],
    ['https://[::1]/a.png', /public internet/],
    ['https://[::ffff:169.254.169.254]/a.png', /public internet/],
    ['https://localhost/a.png', /public internet/],
    ['https://media.svc.cluster.local/a.png', /public internet/],
  ])('refuses %s', async (url, reason) => {
    await expect(fetchPublicImage(url)).rejects.toThrow(reason);
  });
});

describe('a fetch of an image', () => {
  let server: Server | undefined;
  let seen: string[];

  const serve = async (
    answer: (request: IncomingMessage, response: ServerResponse) => void
  ) => {
    seen = [];
    server = createServer((request, response) => {
      seen.push(request.url ?? '');
      answer(request, response);
    });
    await new Promise<void>(resolve => server?.listen(0, '127.0.0.1', resolve));

    return `http://pictures.test:${(server.address() as AddressInfo).port}`;
  };

  const fetchImage = (
    url: string,
    {
      addresses = ['127.0.0.1'],
      blocked = [] as string[],
      ...limits
    }: {
      addresses?: string[];
      blocked?: string[];
      maxBytes?: number;
      timeoutMs?: number;
    } = {}
  ) =>
    createPublicImageFetch({
      reasonAgainst: () => undefined,
      isPublicAddress: address => !blocked.includes(address),
      lookup: ((_host, options, callback) =>
        callback(
          null,
          addresses.map(address => ({ address, family: 4 })) as never
        )) as typeof lookup,
      ...limits,
    })(url);

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise(resolve =>
      server ? server.close(resolve) : resolve(null)
    );
    server = undefined;
  });

  it('takes the name of the file and the type from the bytes, not from the server', async () => {
    const origin = await serve((_, response) => {
      response.setHeader('content-type', 'text/html');
      response.end(PNG);
    });

    const image = await fetchImage(`${origin}/a/Dorf%20platz.php?size=1`);

    expect(image).toMatchObject({
      filename: 'Dorf platz.png',
      mimetype: 'image/png',
    });
    expect(Buffer.from(image.arrayBuffer).equals(PNG)).toBe(true);
  });

  it.each([
    ['a page', '<html><body>Hello</body></html>'],
    ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['nothing', ''],
  ])('refuses %s, even if the server calls it an image', async (_, body) => {
    const origin = await serve((_, response) => {
      response.setHeader('content-type', 'image/png');
      response.end(body);
    });

    await expect(fetchImage(`${origin}/a.png`)).rejects.toThrow(
      /JPEG, PNG, WebP, GIF or AVIF/
    );
  });

  it('does not connect if one of the addresses of the name is private', async () => {
    const origin = await serve((_, response) => response.end(PNG));

    await expect(
      fetchImage(`${origin}/a.png`, {
        addresses: ['8.8.8.8', '127.0.0.1'],
        blocked: ['127.0.0.1'],
      })
    ).rejects.toThrow(/public internet/);
    expect(seen).toEqual([]);
  });

  it('checks the address a redirect leads to as well', async () => {
    const origin = await serve((request, response) => {
      if (request.url === '/a.png') {
        response.writeHead(302, { location: 'http://127.0.0.1:1/b.png' });
      }
      response.end(PNG);
    });

    const follow = createPublicImageFetch({
      reasonAgainst: url =>
        url.hostname === '127.0.0.1' ? 'Not here.' : undefined,
      isPublicAddress: () => true,
      lookup: ((_host, _options, callback) =>
        callback(null, [
          { address: '127.0.0.1', family: 4 },
        ] as never)) as typeof lookup,
    });

    await expect(follow(`${origin}/a.png`)).rejects.toThrow(/Not here/);
    expect(seen).toEqual(['/a.png']);
  });

  it('follows a few redirects, but not forever', async () => {
    const origin = await serve((request, response) => {
      if (request.url === '/start') {
        response.writeHead(301, { location: '/a.png' });
      } else if (request.url === '/loop') {
        response.writeHead(302, { location: '/loop' });
      }
      response.end(PNG);
    });

    await expect(fetchImage(`${origin}/start`)).resolves.toMatchObject({
      filename: 'a.png',
    });
    await expect(fetchImage(`${origin}/loop`)).rejects.toThrow(/redirect/);
    expect(seen.length).toBeLessThan(10);
  });

  it('stops when the image is too large, whatever length the server promised', async () => {
    const origin = await serve((request, response) => {
      response.setHeader('content-type', 'image/png');

      if (request.url === '/promised') {
        response.setHeader('content-length', 5_000);
        response.end(Buffer.concat([PNG, Buffer.alloc(5_000 - PNG.length)]));
      } else {
        response.write(PNG);
        response.write(Buffer.alloc(3_000));
        response.end(Buffer.alloc(3_000));
      }
    });

    for (const path of ['/promised', '/silent']) {
      await expect(
        fetchImage(`${origin}${path}`, { maxBytes: 4_000 })
      ).rejects.toThrow(/larger than/);
    }
  });

  it('gives up on a server that does not finish', async () => {
    const origin = await serve((_, response) => {
      response.write(PNG);
    });

    await expect(
      fetchImage(`${origin}/a.png`, { timeoutMs: 100 })
    ).rejects.toThrow(/too long/);
  });

  it('says what the server answered, but nothing of its text', async () => {
    const origin = await serve((_, response) => {
      response.statusCode = 404;
      response.end('internal secret');
    });

    const error = await fetchImage(`${origin}/a.png`).catch(error => error);

    expect(error.message).toMatch(/404/);
    expect(error.message).not.toContain('secret');
  });
});
