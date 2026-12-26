import { Args, Query, Resolver } from '@nestjs/graphql';
import { CanUpdateAISettings } from '@wepublish/permissions';
import { Permissions } from '@wepublish/permissions/api';

import { AiChatService } from './ai-chat.service';
import { AiSettingCheck, AiSettingCheckArgs } from './ai-setting-check.model';

@Resolver()
export class AiSettingCheckResolver {
  constructor(private chat: AiChatService) {}

  @Permissions(CanUpdateAISettings)
  @Query(() => AiSettingCheck, {
    description:
      'Asks the AI service of an integration which models its key may use. Checks the stored key and url unless others are passed, and saves nothing.',
  })
  aiSettingCheck(@Args() { id, ...form }: AiSettingCheckArgs) {
    return this.chat.check(id, form);
  }
}
