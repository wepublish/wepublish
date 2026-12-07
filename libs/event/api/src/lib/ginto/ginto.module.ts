import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '@wepublish/nest-modules';
import { GintoClient } from './ginto.client';
import { GintoResolver } from './ginto.resolver';
import { GintoService } from './ginto.service';

@Module({
  imports: [PrismaModule, ConfigModule],
  providers: [GintoClient, GintoService, GintoResolver],
  exports: [GintoService],
})
export class GintoModule {}
