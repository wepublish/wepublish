import { generateKeyPairSync } from 'node:crypto';
import { join } from 'node:path';
import { type INestApplication } from '@nestjs/common';
import { NodeAdapter } from '@nestjs/platform-node';
import { Test } from '@nestjs/testing';
import { ApiTokenService } from '@wepublish/api-token/api';
import { FeaturesService } from '@wepublish/features/api';
import { PrismaService } from '@wepublish/nest-modules';
import { WebhookAdminService } from '@wepublish/webhook/api';
import request from 'supertest';
import { AppModule } from './app.module';
import { createPrismaStub } from './testing/prisma-stub';

const keys = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const ENV = {
  NODE_ENV: 'production',
  CONFIG_FILE_PATH: join(__dirname, '..', 'default.yaml'),
  HOST_URL: 'http://localhost:4000',
  WEBSITE_URL: 'http://localhost:3000',
  MEDIA_SERVER_URL: 'http://localhost:4100',
  JWT_PRIVATE_KEY: keys.privateKey,
  JWT_PUBLIC_KEY: keys.publicKey,
  REDIS_URL: '',
  WEBHOOK_STORAGE: 'memory',
};

/**
 * The subscribe API authenticates with the `api-token` passport strategy,
 * which the webhook lib cannot import and so names as a string. Only the
 * real app shows that the name finds the real strategy.
 */
describe('POST /webhooks/subscriptions in the real app', () => {
  let app: INestApplication;
  const createEndpoint = vi.fn();

  beforeAll(async () => {
    Object.entries(ENV).forEach(([name, value]) => vi.stubEnv(name, value));

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(createPrismaStub())
      .compile();

    vi.spyOn(module.get(ApiTokenService), 'resolveToken').mockImplementation(
      async token =>
        token === 'wep_good' ?
          ({
            apiToken: {
              id: 'key-1',
              name: 'Zapier',
              expiresAt: new Date(Date.now() + 86_400_000),
            },
            creator: { id: 'creator-1', email: 'creator@example.test' },
            permissions: ['CAN_MANAGE_WEBHOOKS', 'CAN_GET_ARTICLE'],
          } as never)
        : null
    );
    vi.spyOn(module.get(FeaturesService), 'isEnabled').mockResolvedValue(true);
    vi.spyOn(
      module.get(WebhookAdminService),
      'createEndpoint'
    ).mockImplementation(createEndpoint);

    app = module.createNestApplication(new NodeAdapter());
    await app.listen(0, '127.0.0.1');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  const subscribe = (token?: string) => {
    const call = request(app.getHttpServer()).post('/webhooks/subscriptions');

    return (token ? call.set('Authorization', `Bearer ${token}`) : call).send({
      targetUrl: 'https://hooks.example/abc',
      eventType: 'article.published',
    });
  };

  it('answers 401 without a key and to a key nobody knows', async () => {
    expect((await subscribe()).status).toBe(401);
    expect((await subscribe('wep_unknown')).status).toBe(401);
    expect(createEndpoint).not.toHaveBeenCalled();
  });

  it('registers an endpoint for a good key', async () => {
    createEndpoint.mockResolvedValue({
      endpoint: { id: 'endpoint-1' },
      secret: 'whsec_c2VjcmV0',
    });

    const response = await subscribe('wep_good');

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 'endpoint-1', secret: 'whsec_c2VjcmV0' });
    expect(createEndpoint).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://hooks.example/abc' }),
      {
        userId: 'creator-1',
        apiTokenId: 'key-1',
        permissions: ['CAN_MANAGE_WEBHOOKS', 'CAN_GET_ARTICLE'],
      }
    );
  });
});
