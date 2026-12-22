import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtAuthGuard } from '../authentication/jwt-auth.guard';
import { MediaLinkCacheModule } from '../link-cache/media-link-cache.module';
import { MediaTenants } from './media-tenants';

@Module({
  imports: [ConfigModule, MediaLinkCacheModule],
  providers: [MediaTenants, JwtAuthGuard],
  exports: [MediaTenants, JwtAuthGuard],
})
export class MediaTenantsModule {}
