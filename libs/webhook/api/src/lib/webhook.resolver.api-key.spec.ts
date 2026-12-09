import {
  ApiTokenSession,
  AuthSessionType,
} from '@wepublish/authentication/api';
import { WebhookResolver } from './webhook.resolver';

const apiKey: ApiTokenSession = {
  type: AuthSessionType.ApiToken,
  id: 'api-token-1',
  name: 'Zapier',
  token: 'secret',
  permissions: ['CAN_MANAGE_WEBHOOKS', 'CAN_GET_ARTICLE'],
  createdBy: { id: 'creator-1', email: 'creator@example.test' },
};

describe('WebhookResolver called with an api key', () => {
  const service = {
    createEndpoint: vi.fn(),
    updateEndpoint: vi.fn(),
    eventTypes: vi.fn(),
    eventSamples: vi.fn(),
    instanceName: vi.fn(() => 'example.ch'),
  };
  const resolver = new WebhookResolver(service as never);
  const actor = {
    userId: 'creator-1',
    apiTokenId: 'api-token-1',
    permissions: ['CAN_MANAGE_WEBHOOKS', 'CAN_GET_ARTICLE'],
  };

  it('registers an endpoint for the key, limited to what the key may read', async () => {
    const args = { url: 'https://hooks.example', eventTypes: ['a'] };

    await resolver.createWebhookEndpoint(args as never, apiKey);

    expect(service.createEndpoint).toHaveBeenCalledWith(args, actor);
  });

  it('changes an endpoint with the key’s permissions, not its creator’s', async () => {
    await resolver.updateWebhookEndpoint(
      { id: 'endpoint-1', eventTypes: ['a'] } as never,
      apiKey
    );

    expect(service.updateEndpoint).toHaveBeenCalledWith(
      'endpoint-1',
      { eventTypes: ['a'] },
      actor
    );
  });

  it('is offered the event types the key may read', () => {
    resolver.webhookEventTypes(apiKey);

    expect(service.eventTypes).toHaveBeenCalledWith(actor);
  });

  // What an integration calls first: it proves the address is a We.Publish
  // API and the key is good, and gives the connection a name.
  it('names the instance and the key', () => {
    expect(resolver.webhookConnection(apiKey)).toEqual({
      instanceName: 'example.ch',
      keyName: 'Zapier',
    });
  });

  it('shows samples limited to what the key may read', async () => {
    await resolver.webhookEventSamples(
      { type: 'article.published', includePersonalData: false },
      apiKey
    );

    expect(service.eventSamples).toHaveBeenCalledWith(
      'article.published',
      false,
      actor
    );
  });
});
