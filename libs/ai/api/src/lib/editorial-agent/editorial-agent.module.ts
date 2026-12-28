import { Module } from '@nestjs/common';
import { PrismaModule } from '@wepublish/nest-modules';

import { AiChatService } from '../chat/ai-chat.service';
import { AiSettingCheckResolver } from '../chat/ai-setting-check.resolver';
import {
  EditorialAgentResolver,
  EditorialAgentRuleResolver,
  EditorialAgentRunResolver,
  EditorialSubAgentResolver,
} from './editorial-agent.resolver';
import { EditorialAgentService } from './editorial-agent.service';
import { EditorialAgentRunService } from './editorial-agent-run.service';
import { HouseRuleResolver } from './house-rule.resolver';
import { HouseRuleRunService } from './house-rule-run.service';

@Module({
  imports: [PrismaModule],
  providers: [
    AiChatService,
    AiSettingCheckResolver,
    EditorialAgentService,
    EditorialAgentRunService,
    EditorialAgentResolver,
    EditorialAgentRuleResolver,
    EditorialSubAgentResolver,
    EditorialAgentRunResolver,
    HouseRuleRunService,
    HouseRuleResolver,
  ],
  exports: [AiChatService, EditorialAgentService, EditorialAgentRunService],
})
export class EditorialAgentModule {}
