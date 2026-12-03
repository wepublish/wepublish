import { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter } from '@nestjs/platform-node';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app/app.module';

export function configureApp(app: INestApplication) {
  app.useWebSocketAdapter(
    new WsAdapter(app, { messageParser: () => undefined })
  );
  app.enableShutdownHooks();
}

export async function bootstrap(
  port: number | string = process.env['PORT'] || 4300,
  logger?: NestApplicationOptions['logger']
) {
  const app = await NestFactory.create(AppModule, new NodeAdapter(), {
    logger,
  });
  configureApp(app);
  await app.listen(port);

  return { app, port };
}
