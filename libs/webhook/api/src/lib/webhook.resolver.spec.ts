import { ForbiddenException } from '@nestjs/common';
import {
  GraphQLSchemaBuilderModule,
  GraphQLSchemaFactory,
} from '@nestjs/graphql';
import { Test } from '@nestjs/testing';
import { AUDIT_LOG_METADATA_KEY } from '@wepublish/audit-log/api';
import { ImpersonatingError } from '@wepublish/authentication/api';
import { GraphQLObjectType } from 'graphql';
import { FEATURE_METADATA_KEY } from '@wepublish/features/api';
import { CanGetWebhooks, CanManageWebhooks } from '@wepublish/permissions';
import { PERMISSIONS_METADATA_KEY } from '@wepublish/permissions/api';
import { WebhookResolver } from './webhook.resolver';

const session = {
  type: 'user',
  id: 'session-1',
  user: { id: 'user-1' },
  roles: [{ id: 'role', permissionIDs: ['CAN_GET_ARTICLE'] }],
};

const actor = {
  userId: 'user-1',
  apiTokenId: null,
  permissions: ['CAN_GET_ARTICLE'],
};

const impersonating = { ...session, impersonatedBy: 'support@example.test' };

const legacyToken = {
  type: 'token',
  id: 'token-1',
  name: 'Website',
  token: 'secret',
  roles: [{ id: 'role', permissionIDs: ['CAN_GET_ARTICLE'] }],
};

const build = () => {
  const service = {
    eventTypes: vi.fn(() => []),
    endpoints: vi.fn(),
    endpoint: vi.fn(),
    createEndpoint: vi.fn(async () => ({
      endpoint: { id: 'endpoint-1' },
      secret: 'whsec_x',
    })),
    updateEndpoint: vi.fn(),
    deleteEndpoint: vi.fn(),
    pauseEndpoint: vi.fn(),
    resumeEndpoint: vi.fn(),
    rotateSecret: vi.fn(),
    sendTestEvent: vi.fn(),
    redeliver: vi.fn(),
    redeliverFailed: vi.fn(async () => 3),
    deliveries: vi.fn(),
    delivery: vi.fn(),
    eventSamples: vi.fn(async () => []),
    instanceName: vi.fn(() => 'example.ch'),
  };

  return { service, resolver: new WebhookResolver(service as never) };
};

const metadata = (key: string, method: string) =>
  Reflect.getMetadata(
    key,
    (WebhookResolver.prototype as unknown as Record<string, object>)[method]
  );

describe('WebhookResolver', () => {
  it('is only there while the webhooks feature is on', () => {
    expect(Reflect.getMetadata(FEATURE_METADATA_KEY, WebhookResolver)).toEqual([
      'webhooks',
    ]);
  });

  it.each([
    'webhookEventTypes',
    'webhookEndpoints',
    'webhookEndpoint',
    'webhookDeliveries',
    'webhookDelivery',
    'webhookConnection',
    'webhookEventSamples',
  ])('%s needs the right to read webhooks', method => {
    expect(metadata(PERMISSIONS_METADATA_KEY, method)).toEqual([
      CanGetWebhooks,
    ]);
  });

  it.each([
    'createWebhookEndpoint',
    'updateWebhookEndpoint',
    'deleteWebhookEndpoint',
    'pauseWebhookEndpoint',
    'resumeWebhookEndpoint',
    'rotateWebhookEndpointSecret',
    'sendWebhookTestEvent',
    'redeliverWebhookDelivery',
    'redeliverFailedWebhookDeliveries',
  ])('%s needs the right to manage webhooks', method => {
    expect(metadata(PERMISSIONS_METADATA_KEY, method)).toEqual([
      CanManageWebhooks,
    ]);
  });

  // Without these the audit log files them as "other" with no record type.
  it.each([
    ['pauseWebhookEndpoint', 'update', 'WebhookEndpoint'],
    ['rotateWebhookEndpointSecret', 'update', 'WebhookEndpointSecret'],
    ['sendWebhookTestEvent', 'other', 'WebhookEndpoint'],
    ['redeliverWebhookDelivery', 'other', 'WebhookDelivery'],
    ['redeliverFailedWebhookDeliveries', 'other', 'WebhookEndpoint'],
  ])('%s is filed in the audit log as %s of %s', (method, action, entity) => {
    expect(metadata(AUDIT_LOG_METADATA_KEY, method)).toEqual({
      action,
      entity,
    });
  });

  it('tells a signed-in user which instance they are talking to', () => {
    const { resolver } = build();

    expect(resolver.webhookConnection(session as never)).toEqual({
      instanceName: 'example.ch',
      keyName: null,
    });
  });

  it('shows event samples for what the caller may read', async () => {
    const { resolver, service } = build();

    await resolver.webhookEventSamples(
      { type: 'article.published', includePersonalData: true },
      session as never
    );

    expect(service.eventSamples).toHaveBeenCalledWith(
      'article.published',
      true,
      actor
    );
  });

  it('builds a schema whose endpoint never offers the signing secrets', async () => {
    const module = await Test.createTestingModule({
      imports: [GraphQLSchemaBuilderModule],
    }).compile();
    const schema = await module
      .get(GraphQLSchemaFactory)
      .create([WebhookResolver]);
    const endpoint = schema.getType('WebhookEndpoint') as GraphQLObjectType;
    const fields = Object.keys(endpoint.getFields());

    expect(fields).toContain('url');
    expect(fields.filter(name => /secret$/i.test(name))).toEqual([]);
    expect(
      Object.keys(
        (schema.getType('WebhookDelivery') as GraphQLObjectType).getFields()
      )
    ).toEqual(expect.arrayContaining(['messageId', 'attempts', 'event']));
    expect(
      Object.keys(
        (schema.getType('WebhookEvent') as GraphQLObjectType).getFields()
      ).sort()
    ).toEqual(['createdAt', 'id', 'isTest', 'payload', 'type']);
  });

  it('creates an endpoint on behalf of the signed-in user', async () => {
    const { resolver, service } = build();
    const args = { url: 'https://receiver.example', eventTypes: ['a'] };

    await expect(
      resolver.createWebhookEndpoint(args as never, session as never)
    ).resolves.toEqual({ endpoint: { id: 'endpoint-1' }, secret: 'whsec_x' });
    expect(service.createEndpoint).toHaveBeenCalledWith(args, actor);
  });

  it('checks event types against what the caller holds', () => {
    const { resolver, service } = build();

    resolver.webhookEventTypes(session as never);

    expect(service.eventTypes).toHaveBeenCalledWith(actor);
  });

  it('passes the id and the changes of an update apart', async () => {
    const { resolver, service } = build();

    await resolver.updateWebhookEndpoint(
      { id: 'endpoint-1', description: 'CRM' } as never,
      session as never
    );

    expect(service.updateEndpoint).toHaveBeenCalledWith(
      'endpoint-1',
      { description: 'CRM' },
      actor
    );
  });

  it.each([
    [
      'createWebhookEndpoint',
      (r: WebhookResolver) =>
        r.createWebhookEndpoint({} as never, impersonating as never),
    ],
    [
      'updateWebhookEndpoint',
      (r: WebhookResolver) =>
        r.updateWebhookEndpoint({ id: 'e' } as never, impersonating as never),
    ],
    [
      'rotateWebhookEndpointSecret',
      (r: WebhookResolver) =>
        r.rotateWebhookEndpointSecret('e', impersonating as never),
    ],
  ])('%s is refused while signed in as someone else', async (_, call) => {
    const { resolver, service } = build();

    await expect(async () => call(resolver)).rejects.toBeInstanceOf(
      ImpersonatingError
    );
    expect(service.createEndpoint).not.toHaveBeenCalled();
    expect(service.updateEndpoint).not.toHaveBeenCalled();
    expect(service.rotateSecret).not.toHaveBeenCalled();
  });

  it('has nobody to send on behalf of with a legacy token', async () => {
    const { resolver, service } = build();

    await expect(async () =>
      resolver.createWebhookEndpoint({} as never, legacyToken as never)
    ).rejects.toThrow(ForbiddenException);
    expect(service.createEndpoint).not.toHaveBeenCalled();
  });

  it('reports how many failed deliveries were queued again', async () => {
    const { resolver, service } = build();
    const since = new Date('2026-12-01');

    await expect(
      resolver.redeliverFailedWebhookDeliveries('endpoint-1', since)
    ).resolves.toBe(3);
    expect(service.redeliverFailed).toHaveBeenCalledWith('endpoint-1', since);
  });
});
