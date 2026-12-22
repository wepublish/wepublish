import { Module } from '@nestjs/common';

import { AppController } from './app.controller';
import { HealthController } from './health.controller';
import { MediaTenantsModule } from '@wepublish/media/api';
import { DragonflyModule } from '@wepublish/dragonfly/api';
import { KvCacheModule } from '@wepublish/kv-ttl-cache/api';
import { ConfigModule } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-node';
import { SentryModule, SentryGlobalFilter } from '@sentry/nestjs/setup';
import { APP_FILTER } from '@nestjs/core';

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
    }),
    DragonflyModule.forRoot(),
    KvCacheModule.forRoot(),
    MulterModule.register({
      limits: {
        fileSize: 20 * 1024 * 1024, // 20 MB
      },
    }),
    SentryModule.forRoot(),
    MediaTenantsModule,
  ],
  controllers: [HealthController, AppController],
  providers: [
    {
      provide: APP_FILTER,
      useClass: SentryGlobalFilter,
    },
  ],
  exports: [],
})
export class AppModule {}
