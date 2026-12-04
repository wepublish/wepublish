import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { OnGatewayConnection, WebSocketGateway } from '@nestjs/websockets';
import { AddressInfo } from 'net';
import { bootstrap, configureApp } from './bootstrap';

@WebSocketGateway({ path: '/probe' })
class ProbeGateway implements OnGatewayConnection {
  handleConnection(client: { send(data: string): void }) {
    client.send('hello');
  }
}

@Module({ providers: [ProbeGateway] })
class ProbeModule {}

describe('bootstrap', () => {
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
      const socket = new WebSocket(`ws://127.0.0.1:${port}/probe`);
      const message = await new Promise<string>((resolve, reject) => {
        socket.onmessage = event => resolve(String(event.data));
        socket.onerror = () => reject(new Error('socket failed'));
      });

      expect(message).toBe('hello');
      socket.close();
    } finally {
      await app.close();
    }
  });
});
