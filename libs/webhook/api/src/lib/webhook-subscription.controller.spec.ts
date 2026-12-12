import {
  BadRequestException,
  ForbiddenException,
  INestApplication,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PassportModule, PassportStrategy } from '@nestjs/passport';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { AuditLogService } from '@wepublish/audit-log/api';
import {
  ApiTokenSession,
  AuthSessionType,
  BLOCKED_API_TOKEN,
  OptionalAuthenticationGuard,
  PublicGuard,
} from '@wepublish/authentication/api';
import { FeatureGuard, FeaturesService } from '@wepublish/features/api';
import { OneOfGuard } from '@wepublish/nest-modules';
import { Strategy } from 'passport-http-bearer';
import request from 'supertest';
import { WebhookAdminService } from './webhook-admin.service';
import { WebhookSubscriptionController } from './webhook-subscription.controller';

const key = (
  id: string,
  permissions: string[],
  name = 'Zapier'
): ApiTokenSession => ({
  type: AuthSessionType.ApiToken,
  id,
  name,
  token: 'not-used',
  permissions,
  createdBy: { id: 'creator-1', email: 'creator@example.test' },
});

const keys: Record<string, ApiTokenSession> = {
  wep_good: key('key-1', ['CAN_MANAGE_WEBHOOKS', 'CAN_GET_ARTICLE']),
  wep_reader: key('key-2', ['CAN_GET_WEBHOOKS', 'CAN_GET_ARTICLE']),
};

/** Stands in for the real `api-token` strategy, which lives in a lib above. */
@Injectable()
class FakeApiTokenStrategy extends PassportStrategy(Strategy, 'api-token') {
  public validate(token: string) {
    if (token === 'wep_blocked') {
      throw new UnauthorizedException('The API key is blocked', {
        cause: BLOCKED_API_TOKEN,
      });
    }

    return keys[token] ?? false;
  }
}

/** The global guard tries a session first; none of these tokens is one. */
@Injectable()
class NoSessionStrategy extends PassportStrategy(Strategy, 'session') {
  public validate() {
    return false;
  }
}

describe('WebhookSubscriptionController', () => {
  let app: INestApplication;
  let enabled: boolean;
  const service = {
    createEndpoint: vi.fn(),
    deleteEndpointOfKey: vi.fn(),
  };
  const audit = { record: vi.fn() };

  const subscribe = (token: string | null, body: unknown = undefined) => {
    const call = request(app.getHttpServer()).post('/webhooks/subscriptions');

    return (token ? call.set('Authorization', `Bearer ${token}`) : call).send(
      (body ?? {
        targetUrl: 'https://hooks.zapier.example/abc',
        eventType: 'article.published',
      }) as object
    );
  };

  const unsubscribe = (token: string | null, id = 'endpoint-1') => {
    const call = request(app.getHttpServer()).delete(
      `/webhooks/subscriptions/${id}`
    );

    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [WebhookSubscriptionController],
      providers: [
        FakeApiTokenStrategy,
        NoSessionStrategy,
        // The guards every request of the real app goes through.
        { provide: APP_GUARD, useClass: OptionalAuthenticationGuard },
        { provide: APP_GUARD, useClass: OneOfGuard },
        PublicGuard,
        FeatureGuard,
        { provide: WebhookAdminService, useValue: service },
        { provide: AuditLogService, useValue: audit },
        {
          provide: FeaturesService,
          useValue: { isEnabled: async () => enabled },
        },
      ],
    }).compile();

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    enabled = true;
    service.createEndpoint.mockResolvedValue({
      endpoint: { id: 'endpoint-1' },
      secret: 'whsec_c2VjcmV0',
    });
    service.deleteEndpointOfKey.mockResolvedValue(undefined);
  });

  describe('POST /webhooks/subscriptions', () => {
    it('registers an endpoint for the key and returns its id and secret', async () => {
      const response = await subscribe('wep_good', {
        targetUrl: 'https://hooks.zapier.example/abc',
        eventType: 'article.published',
        includePersonalData: true,
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: 'endpoint-1',
        secret: 'whsec_c2VjcmV0',
      });
      expect(service.createEndpoint).toHaveBeenCalledWith(
        {
          url: 'https://hooks.zapier.example/abc',
          eventTypes: ['article.published'],
          includePersonalData: true,
          description: 'Registered with the API key "Zapier"',
        },
        {
          userId: 'creator-1',
          apiTokenId: 'key-1',
          permissions: ['CAN_MANAGE_WEBHOOKS', 'CAN_GET_ARTICLE'],
        }
      );
    });

    it('leaves personal data out unless it is asked for', async () => {
      await subscribe('wep_good');

      expect(service.createEndpoint).toHaveBeenCalledWith(
        expect.objectContaining({ includePersonalData: false }),
        expect.anything()
      );
    });

    it('files the registration in the audit log, without the secret', async () => {
      await subscribe('wep_good');

      expect(audit.record).toHaveBeenCalledWith({
        mutation: 'POST /webhooks/subscriptions',
        action: 'create',
        entity: 'WebhookEndpoint',
        recordId: 'endpoint-1',
        actorType: 'token',
        userId: 'creator-1',
        userEmail: 'creator@example.test',
        tokenName: 'Zapier',
        sessionId: 'key-1',
        impersonatedBy: null,
        success: true,
      });
      expect(JSON.stringify(audit.record.mock.calls)).not.toContain('whsec_');
    });

    it.each([
      ['no key', null],
      ['a key nobody knows', 'wep_unknown'],
      ['a blocked key', 'wep_blocked'],
      ['a session token', 'a-session-token'],
    ])('answers 401 to %s', async (_what, token) => {
      const response = await subscribe(token);

      expect(response.status).toBe(401);
      expect(service.createEndpoint).not.toHaveBeenCalled();
    });

    it('answers 403 to a key that may not manage webhooks', async () => {
      const response = await subscribe('wep_reader');

      expect(response.status).toBe(403);
      expect(response.body.message).toContain('CAN_MANAGE_WEBHOOKS');
      expect(service.createEndpoint).not.toHaveBeenCalled();
    });

    it('answers 403 while the webhooks feature is off', async () => {
      enabled = false;

      const response = await subscribe('wep_good');

      expect(response.status).toBe(403);
      expect(service.createEndpoint).not.toHaveBeenCalled();
    });

    it('does not tell an anonymous caller whether the feature is on', async () => {
      enabled = false;

      expect((await subscribe(null)).status).toBe(401);
    });

    it.each([
      ['no target', { eventType: 'article.published' }],
      ['no event type', { targetUrl: 'https://hooks.example/a' }],
      ['a list of event types', { targetUrl: 'https://a.example', eventType: ['a'] }],
      [
        'a personal-data switch that is not yes or no',
        {
          targetUrl: 'https://hooks.example/a',
          eventType: 'article.published',
          includePersonalData: 'yes',
        },
      ],
    ])('answers 400 to a request with %s', async (_what, body) => {
      const response = await subscribe('wep_good', body);

      expect(response.status).toBe(400);
      expect(service.createEndpoint).not.toHaveBeenCalled();
    });

    it.each([
      [400, new BadRequestException('The address is not allowed.')],
      [403, new ForbiddenException('You may not read these events.')],
    ])(
      'passes a refusal on as %i and files it in the audit log',
      async (status, error) => {
        service.createEndpoint.mockRejectedValue(error);

        const response = await subscribe('wep_good');

        expect(response.status).toBe(status);
        expect(response.body.message).toBe(error.message);
        expect(audit.record).toHaveBeenCalledWith(
          expect.objectContaining({
            mutation: 'POST /webhooks/subscriptions',
            recordId: null,
            success: false,
            errorMessage: error.message,
          })
        );
      }
    );
  });

  describe('DELETE /webhooks/subscriptions/:id', () => {
    it('removes an endpoint of the key and answers 204', async () => {
      const response = await unsubscribe('wep_good');

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(service.deleteEndpointOfKey).toHaveBeenCalledWith(
        'endpoint-1',
        'key-1'
      );
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          mutation: 'DELETE /webhooks/subscriptions/:id',
          action: 'delete',
          entity: 'WebhookEndpoint',
          recordId: 'endpoint-1',
          tokenName: 'Zapier',
          success: true,
        })
      );
    });

    it('answers 404 for an endpoint the key did not register', async () => {
      service.deleteEndpointOfKey.mockRejectedValue(
        new NotFoundException('Webhook endpoint endpoint-1 was not found.')
      );

      const response = await unsubscribe('wep_good');

      expect(response.status).toBe(404);
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({ recordId: 'endpoint-1', success: false })
      );
    });

    it('answers 401 without a key and 403 to a key that may not manage webhooks', async () => {
      expect((await unsubscribe(null)).status).toBe(401);
      expect((await unsubscribe('wep_reader')).status).toBe(403);
      expect(service.deleteEndpointOfKey).not.toHaveBeenCalled();
    });
  });
});
