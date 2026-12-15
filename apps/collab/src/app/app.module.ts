import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { CollaborationModule } from '@wepublish/collaboration/api';
import { HealthController } from './health.controller';

@Module({
  imports: [SentryModule.forRoot(), CollaborationModule],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: SentryGlobalFilter }],
})
export class AppModule {}
