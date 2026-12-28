import { CanUpdateAISettings } from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';

import { AiChatService } from './ai-chat.service';
import { AiSettingCheckStatus } from './ai-setting-check.model';
import { AiSettingCheckResolver } from './ai-setting-check.resolver';

describe('AiSettingCheckResolver', () => {
  it('is only for those who may change the AI integrations', () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_METADATA_KEY,
        AiSettingCheckResolver.prototype.aiSettingCheck
      )
    ).toEqual([CanUpdateAISettings]);
  });

  it('checks the integration with what the form holds', async () => {
    const answer = {
      status: AiSettingCheckStatus.OK,
      models: ['m'],
      url: null,
      message: null,
    };
    const chat = { check: vi.fn().mockResolvedValue(answer) };
    const resolver = new AiSettingCheckResolver(
      chat as unknown as AiChatService
    );

    expect(
      await resolver.aiSettingCheck({
        id: 'we-assist',
        apiKey: 'sk-typed',
        url: '',
      })
    ).toBe(answer);
    expect(chat.check).toHaveBeenCalledWith('we-assist', {
      apiKey: 'sk-typed',
      url: '',
    });
  });
});
