import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import { CloseCode, COLLAB_PROTOCOL } from '@wepublish/collaboration/api';
import { IncomingMessage } from 'http';
import { AddressInfo } from 'net';
import { bootstrap, configureApp } from './bootstrap';

@WebSocketGateway({ path: '/probe' })
class ProbeGateway implements OnGatewayConnection {
  handleConnection(client: { send(data: string): void }) {
    client.send('hello');
  }
}

@WebSocketGateway({ path: '/:tenant/probe' })
class TenantProbeGateway implements OnGatewayConnection {
  handleConnection(
    client: { send(data: string): void },
    req: IncomingMessage & { params?: Record<string, string> }
  ) {
    client.send(`hello ${req.params?.['tenant']}`);
  }
}

@Module({ providers: [ProbeGateway, TenantProbeGateway] })
class ProbeModule {}

const receive = (url: string, protocols?: string[]) =>
  new Promise<string>((resolve, reject) => {
    const socket = new WebSocket(url, protocols);
    socket.onmessage = event => {
      resolve(String(event.data));
      socket.close();
    };
    socket.onclose = event => reject(new Error(`closed with ${event.code}`));
    socket.onerror = () => reject(new Error('socket failed'));
  });

describe('bootstrap', () => {
  beforeEach(() => {
    vi.stubEnv('API_URL', 'http://127.0.0.1:1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('refuses to start without a valid API_URL', async () => {
    vi.stubEnv('API_URL', '');

    await expect(bootstrap(0, false)).rejects.toThrow(/API_URL/);
  });

  it('accepts collab sockets under the tenant path', async () => {
    const { app } = await bootstrap(0, false);

    try {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const socket = new WebSocket(
        `ws://127.0.0.1:${port}/local/v1/collab?room=tag:abc`,
        [COLLAB_PROTOCOL, 'token']
      );
      const code = await new Promise<number>((resolve, reject) => {
        socket.onclose = event => resolve(event.code);
        socket.onerror = () => reject(new Error('socket failed'));
      });

      expect(code).toBe(CloseCode.InternalError);
    } finally {
      await app.close();
    }
  });

  it('answers the health check', async () => {
    const { app } = await bootstrap(0, false);

    try {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${port}/health`);

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'ok' });
    } finally {
      await app.close();
    }
  });

  it('serves websocket gateways next to http on the node adapter', async () => {
    const app = await NestFactory.create(ProbeModule, new NodeAdapter(), {
      logger: false,
    });
    configureApp(app);
    await app.listen(0, '127.0.0.1');

    try {
      const { port } = app.getHttpServer().address() as AddressInfo;
      const url = `ws://127.0.0.1:${port}`;

      expect(await receive(`${url}/probe`)).toBe('hello');
      expect(await receive(`${url}/acme/probe?x=1`)).toBe('hello acme');
      await expect(receive(`${url}/probe/x`)).rejects.toThrow(
        `closed with ${CloseCode.NotFound}`
      );
      await expect(receive(`${url}/a/b/probe`)).rejects.toThrow(
        `closed with ${CloseCode.NotFound}`
      );
    } finally {
      await app.close();
    }
  });

  it('takes its upgrade listener off the server when it closes', async () => {
    const app = await NestFactory.create(ProbeModule, new NodeAdapter(), {
      logger: false,
    });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer();

    expect(server.listenerCount('upgrade')).toBe(1);
    await app.close();
    expect(server.listenerCount('upgrade')).toBe(0);
  });
});
