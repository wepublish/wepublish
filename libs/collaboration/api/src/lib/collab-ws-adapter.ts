import { WsAdapter } from '@nestjs/platform-ws';
import { IncomingMessage, Server } from 'http';
import { Duplex } from 'stream';
import { CloseCode } from './close-codes';

type RoutedServer = {
  path: string;
  handleUpgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
    done: (ws: {
      close(code: number): void;
      pause(): void;
      terminate(): void;
    }) => void
  ): void;
  emit(event: 'connection', ws: unknown, request: IncomingMessage): void;
};

export const CLOSE_GRACE = 1000;

export type RoutedRequest = IncomingMessage & {
  params?: Record<string, string>;
};

const matchPath = (template: string, pathname: string) =>
  new RegExp(`^${template.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`).exec(pathname);

export class CollabWsAdapter extends WsAdapter {
  protected override ensureHttpServerExists(port: number, httpServer?: Server) {
    if (!httpServer || this.httpServersRegistry.has(port)) {
      return super.ensureHttpServerExists(port, httpServer);
    }

    this.httpServersRegistry.set(port, httpServer);

    const upgradeListener = (
      request: RoutedRequest,
      socket: Duplex,
      head: Buffer
    ) => {
      try {
        const { pathname } = new URL(
          request.url ?? '/',
          `ws://${request.headers.host}/`
        );
        const servers: RoutedServer[] = this.wsServersRegistry.get(port) ?? [];

        for (const wsServer of servers) {
          const match = matchPath(wsServer.path, pathname);

          if (match) {
            request.params = { ...match.groups };
            return wsServer.handleUpgrade(request, socket, head, ws =>
              wsServer.emit('connection', ws, request)
            );
          }
        }

        if (!servers[0]) {
          return socket.destroy();
        }

        servers[0].handleUpgrade(request, socket, head, ws => {
          ws.close(CloseCode.NotFound);
          ws.pause();
          setTimeout(() => ws.terminate(), CLOSE_GRACE);
        });
      } catch (err) {
        socket.on('error', () => socket.destroy());
        socket.once('finish', () => socket.destroy());
        socket.end(`HTTP/1.1 400\r\n${(err as Error).message}`);
      }
    };

    httpServer.on('upgrade', upgradeListener);
    (
      this as unknown as {
        upgradeListenersRegistry: Map<number, typeof upgradeListener>;
      }
    ).upgradeListenersRegistry.set(port, upgradeListener);

    return httpServer;
  }
}
