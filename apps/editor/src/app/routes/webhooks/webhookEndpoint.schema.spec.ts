import type {
  FullWebhookEndpointFragment,
  WebhookEventTypesQuery,
} from '@wepublish/editor/api';
import { WebhookEndpointStatus } from '@wepublish/editor/api';

import {
  eventTypeOptions,
  fromWebhookEndpoint,
  notifyUserOptions,
  toWebhookEndpointChanges,
  toWebhookEndpointVariables,
  webhookEndpointSchema,
} from './webhookEndpoint.schema';

const valid = {
  url: 'https://receiver.example/hooks',
  description: 'Newsletter tool',
  eventTypes: ['article.published'],
  includePersonalData: false,
  notifyUserIds: ['user-2'],
};

const eventType = (
  type: string,
  permitted: boolean
): WebhookEventTypesQuery['webhookEventTypes'][number] => ({
  __typename: 'WebhookEventTypeInfo',
  type,
  description: `About ${type}`,
  permission: 'CAN_GET_ARTICLE',
  permitted,
  example: {},
});

describe('webhookEndpointSchema', () => {
  it('accepts an https address with at least one event type', () => {
    expect(webhookEndpointSchema.safeParse(valid).success).toBe(true);
  });

  it('needs nobody to be told besides the creator', () => {
    expect(
      webhookEndpointSchema.safeParse({ ...valid, notifyUserIds: [] }).success
    ).toBe(true);
  });

  it.each([
    ['plain http', 'http://receiver.example/hooks'],
    ['no address at all', 'receiver'],
    ['nothing', ''],
  ])('refuses %s as the address', (_, url) => {
    const result = webhookEndpointSchema.safeParse({ ...valid, url });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['url']);
  });

  it('needs an event type', () => {
    const result = webhookEndpointSchema.safeParse({
      ...valid,
      eventTypes: [],
    });

    expect(result.error?.issues[0].path).toEqual(['eventTypes']);
  });
});

describe('eventTypeOptions', () => {
  it('offers what the reader may subscribe to, and keeps what the endpoint has', () => {
    expect(
      eventTypeOptions(
        [
          eventType('article.published', true),
          eventType('invoice.paid', false),
          eventType('subscription.created', false),
        ],
        ['invoice.paid', 'gone.event']
      )
    ).toEqual([
      { value: 'article.published', label: 'article.published' },
      { value: 'invoice.paid', label: 'invoice.paid' },
      { value: 'gone.event', label: 'gone.event' },
    ]);
  });
});

describe('notifyUserOptions', () => {
  const user = (id: string, name: string) => ({
    __typename: 'User' as const,
    id,
    name,
  });

  it('offers who can be chosen, by name, and keeps who the endpoint has', () => {
    expect(
      notifyUserOptions(
        [user('user-1', 'Ada Lovelace'), user('user-2', 'Grace Hopper')],
        [user('user-2', 'Grace Hopper'), user('user-3', 'Alan Turing')]
      )
    ).toEqual([
      { value: 'user-1', label: 'Ada Lovelace' },
      { value: 'user-2', label: 'Grace Hopper' },
      { value: 'user-3', label: 'Alan Turing' },
    ]);
  });

  it('offers nobody while the list is loading', () => {
    expect(notifyUserOptions(undefined)).toEqual([]);
  });
});

describe('mapping', () => {
  it('fills the form from an endpoint and sends it back unchanged', () => {
    const endpoint: FullWebhookEndpointFragment = {
      __typename: 'WebhookEndpoint',
      id: 'endpoint-1',
      createdAt: '2026-12-01T00:00:00.000Z',
      modifiedAt: '2026-12-01T00:00:00.000Z',
      ...valid,
      includePersonalData: true,
      status: WebhookEndpointStatus.Active,
      statusReason: null,
      failingSince: null,
      apiTokenId: null,
      createdById: 'user-1',
      createdBy: null,
      notifyUsers: [{ __typename: 'User', id: 'user-2', name: 'Grace Hopper' }],
    };

    const values = fromWebhookEndpoint(endpoint);

    expect(values).toEqual({ ...valid, includePersonalData: true });
    expect(
      toWebhookEndpointVariables(webhookEndpointSchema.parse(values))
    ).toEqual({ ...valid, includePersonalData: true });
  });

  // Whether an endpoint gets personal data is fixed when it is created.
  it('sends changes without the personal-data choice', () => {
    const { includePersonalData: _fixed, ...changes } = valid;

    expect(
      toWebhookEndpointChanges(
        webhookEndpointSchema.parse({ ...valid, includePersonalData: true })
      )
    ).toEqual(changes);
  });
});
