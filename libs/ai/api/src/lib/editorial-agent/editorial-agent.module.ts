import { Module } from '@nestjs/common';
import { PrismaModule } from '@wepublish/nest-modules';

import { AiChatService } from '../chat/ai-chat.service';
import { AiSettingCheckResolver } from '../chat/ai-setting-check.resolver';
import {
  EditorialAgentResolver,
  EditorialAgentRunResolver,
  EditorialSubAgentResolver,
} from './editorial-agent.resolver';
import { EditorialAgentService } from './editorial-agent.service';
import { EditorialAgentRunService } from './editorial-agent-run.service';

@Module({
  imports: [PrismaModule],
  providers: [
    AiChatService,
    AiSettingCheckResolver,
    EditorialAgentService,
    EditorialAgentRunService,
    EditorialAgentResolver,
    EditorialSubAgentResolver,
    EditorialAgentRunResolver,
  ],
  exports: [AiChatService, EditorialAgentService, EditorialAgentRunService],
})
export class EditorialAgentModule {}
