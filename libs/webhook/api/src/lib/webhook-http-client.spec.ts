import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { OutgoingRequestRefusedError } from './outgoing-request-guard';
import { MAX_RESPONSE_BYTES, WebhookHttpClient } from './webhook-http-client';

type Handler = (
  req: IncomingMessage,
  res: ServerResponse,
  body: string
) => void;

describe('WebhookHttpClient', () => {
  let server: Server;
  let port: number;
  let handler: Handler;
  const received: { headers: IncomingMessage['headers']; body: string }[] = [];

  const relaxed = () =>
    new WebhookHttpClient({ allowPrivateTargets: true, timeoutMs: 500 });

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        received.push({ headers: req.headers, body });
        handler(req, res, body);
      });
    });
    await new Promise<void>(resolve =>
      server.listen(0, '127.0.0.1', () => resolve())
    );
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(() => {
    received.length = 0;
    handler = (_, res) => res.writeHead(200).end('ok');
  });

  it('posts the body as JSON with the given headers', async () => {
    const response = await relaxed().post(
      `http://127.0.0.1:${port}/in`,
      { 'webhook-id': 'msg_1' },
      '{"a":1}'
    );

    expect(response).toMatchObject({ status: 200, body: 'ok' });
    expect(received).toHaveLength(1);
    expect(received[0].body).toBe('{"a":1}');
    expect(received[0].headers).toMatchObject({
      'content-type': 'application/json',
      'webhook-id': 'msg_1',
      'user-agent': expect.stringContaining('We.Publish'),
    });
  });

  it('connects to the address the guard checked, not to what the name resolves to later', async () => {
    const lookup = vi
      .fn()
      .mockResolvedValue([{ address: '127.0.0.1', family: 4 }]);
    const client = new WebhookHttpClient({
      allowPrivateTargets: true,
      timeoutMs: 500,
      lookup,
    });

    const response = await client.post(
      `http://receiver.invalid:${port}/in`,
      {},
      '{}'
    );

    expect(response.status).toBe(200);
    expect(received[0].headers.host).toBe(`receiver.invalid:${port}`);
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('refuses a private target without sending anything', async () => {
    const client = new WebhookHttpClient({
      allowPrivateTargets: false,
      timeoutMs: 500,
    });

    await expect(
      client.post(`https://127.0.0.1:${port}/in`, {}, '{}')
    ).rejects.toThrow(OutgoingRequestRefusedError);
    expect(received).toHaveLength(0);
  });

  it('does not follow redirects', async () => {
    handler = (req, res) => {
      if (req.url === '/in') {
        res
          .writeHead(302, { location: `http://127.0.0.1:${port}/other` })
          .end();
      } else {
        res.writeHead(200).end('followed');
      }
    };

    const response = await relaxed().post(
      `http://127.0.0.1:${port}/in`,
      {},
      '{}'
    );

    expect(response.status).toBe(302);
    expect(received).toHaveLength(1);
  });

  it('returns the status and Retry-After of a refusal', async () => {
    handler = (_, res) =>
      res.writeHead(429, { 'retry-after': '120' }).end('slow down');

    await expect(
      relaxed().post(`http://127.0.0.1:${port}/in`, {}, '{}')
    ).resolves.toEqual({ status: 429, body: 'slow down', retryAfter: '120' });
  });

  it('keeps no more than 64 KB of a response', async () => {
    handler = (_, res) =>
      res.writeHead(200).end('x'.repeat(MAX_RESPONSE_BYTES * 3));

    const response = await relaxed().post(
      `http://127.0.0.1:${port}/in`,
      {},
      '{}'
    );

    expect(MAX_RESPONSE_BYTES).toBe(64 * 1024);
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(MAX_RESPONSE_BYTES);
  });

  it('gives up on a receiver that does not answer in time', async () => {
    handler = () => undefined;

    await expect(
      new WebhookHttpClient({ allowPrivateTargets: true, timeoutMs: 100 }).post(
        `http://127.0.0.1:${port}/in`,
        {},
        '{}'
      )
    ).rejects.toThrow(/timed out/i);
  });

  it('gives up on a receiver that answers too slowly, even while bytes keep coming', async () => {
    handler = (_, res) => {
      res.writeHead(200);
      const drip = setInterval(() => res.write('.'), 20);
      res.on('close', () => clearInterval(drip));
    };

    await expect(
      new WebhookHttpClient({ allowPrivateTargets: true, timeoutMs: 150 }).post(
        `http://127.0.0.1:${port}/in`,
        {},
        '{}'
      )
    ).rejects.toThrow(/timed out/i);
  });
});
