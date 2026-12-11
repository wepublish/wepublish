import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthenticationModule } from '@wepublish/authentication/api';
import { ImageModule } from '@wepublish/image/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { WebsiteSettingsModule } from '@wepublish/settings/api';

import { PuckAiController } from './puck-ai.controller';
import { PuckAiToolsService } from './puck-ai-tools.service';

@Module({
  imports: [
    ConfigModule,
    AuthenticationModule,
    PrismaModule,
    ImageModule,
    WebsiteSettingsModule,
  ],
  controllers: [PuckAiController],
  providers: [PuckAiToolsService],
})
export class PuckContentModule {}
