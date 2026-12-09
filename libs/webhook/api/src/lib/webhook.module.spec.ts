import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import { Injectable } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test, TestingModule } from '@nestjs/testing';
import { WebhookDeliveries, WebhookEndpoints } from '@nestjs/webhooks';
import { PrismaClient } from '@prisma/client';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { FeaturesService } from '@wepublish/features/api';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { Webhook } from 'standardwebhooks';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { PERSONAL_DATA_TENANT } from './webhook-config';
import { WebhookSubscriptionController } from './webhook-subscription.controller';
import { Webhook as SendsWebhook, WebhookContext } from './webhook.decorator';
import { WebhookModule } from './webhook.module';

type Received = {
  path: string;
  headers: IncomingMessage['headers'];
  body: string;
};

/** A business service as a domain lib writes it. */
@Injectable()
class Accounts {
  @SendsWebhook('user.created', {
    after: ({ result }: WebhookContext<[], { id: string }>) => ({
      userId: result.id,
      origin: 'signup' as const,
      createdAt: '2026-12-08T09:30:00.000Z',
    }),
    dedupeKey: data => `user.created:${data.userId}`,
  })
  async signUp(id = 'user-1') {
    return { id };
  }
}

/**
 * The whole path once, through the real module and the real
 * `@nestjs/webhooks` (with its in-memory stores): a decorated business
 * method runs, the message goes through the outbox, the worker posts it over
 * HTTP, and the receiver verifies the signature with the reference library.
 */
describe('WebhookModule', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let server: Server;
  let received: Received[];
  let statuses: number[];
  let module: TestingModule;
  let db: FakeWebhookPrisma;
  let enabled: boolean;
  let base: string;
  const environment = { ...process.env };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        received.push({
          path: req.url ?? '',
          headers: req.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res.writeHead(statuses.shift() ?? 200).end();
      });
    });
    await new Promise<void>(resolve =>
      server.listen(0, '127.0.0.1', () => resolve())
    );
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(async () => {
    process.env['APP_ENVIRONMENT'] = 'local';
    process.env['WEBHOOK_ALLOW_PRIVATE_TARGETS'] = 'true';
    process.env['WEBHOOK_STORAGE'] = 'memory';
    process.env['APP_SECRET_KEY'] = 'a-secret-key-for-this-spec-only';

    received = [];
    statuses = [];
    enabled = true;
    db = new FakeWebhookPrisma();
    db.user.add({
      id: 'admin',
      active: true,
      roleIDs: ['admin'],
      firstName: 'Ada',
      name: 'Lovelace',
      email: 'ada@example.test',
    });
    db.user.add({
      id: 'user-1',
      firstName: 'Grace',
      name: 'Hopper',
      email: 'grace@example.test',
    });
    db.userRole.add({ id: 'admin', permissionIDs: [] });

    module = await Test.createTestingModule({
      imports: [
        ScheduleModule.forRoot(),
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        WebhookModule,
      ],
      providers: [Accounts],
    })
      .useMocker(token => {
        if (token === DistributedClaims) {
          return { claim: async () => 'not-configured' };
        }

        if (token === FeaturesService) {
          return { isEnabled: async () => enabled };
        }

        return undefined;
      })
      .overrideProvider(PrismaClient)
      .useValue(db)
      .compile();
    // The worker and the schedules start with the application.
    await module.init();
  });

  afterEach(async () => {
    await module.close();
    process.env = { ...environment };
  });

  /** An endpoint as the admin API will create it: the package's and ours. */
  const subscribe = async (path = '/hook', includePersonalData = false) => {
    const endpoint = await module.get(WebhookEndpoints).create({
      url: `${base}${path}`,
      eventTypes: ['user.created'],
      tenant: includePersonalData ? PERSONAL_DATA_TENANT : null,
    });

    db.webhookEndpointSettings.add({ id: endpoint.id, includePersonalData });

    return endpoint;
  };
  const at = (path: string) => received.filter(one => one.path === path);
  const deliveries = (endpointId: string) =>
    module.get(WebhookDeliveries).list({ endpointId });
  const settled = async (endpointId: string, count = 1) =>
    vi.waitFor(
      async () => {
        const list = await deliveries(endpointId);

        expect(list).toHaveLength(count);
        expect(list.every(({ status }) => status !== 'pending')).toBe(true);

        return list;
      },
      { timeout: 8000, interval: 20 }
    );

  it('delivers the webhook of a decorated method to the receiver, signed', async () => {
    const endpoint = await subscribe();

    await module.get(Accounts).signUp();
    const [delivery] = await settled(endpoint.id);

    expect(delivery.status).toBe('succeeded');
    expect(received).toHaveLength(1);
    expect(
      new Webhook(endpoint.secret).verify(
        received[0].body,
        received[0].headers as Record<string, string>
      )
    ).toEqual({
      type: 'user.created',
      timestamp: expect.any(String),
      data: {
        userId: 'user-1',
        origin: 'signup',
        createdAt: '2026-12-08T09:30:00.000Z',
      },
    });
  });

  it('sends a refused message once and logs it as failed', async () => {
    statuses = [500];
    const endpoint = await subscribe();

    await module.get(Accounts).signUp();
    const [delivery] = await settled(endpoint.id);

    expect(delivery).toMatchObject({
      status: 'failed',
      attempts: 1,
      lastStatusCode: 500,
    });
    expect(received).toHaveLength(1);
  });

  it('sends a fact that is reported twice only once', async () => {
    const endpoint = await subscribe();

    await module.get(Accounts).signUp();
    await settled(endpoint.id);
    await module.get(Accounts).signUp();
    await module.get(Accounts).signUp('user-2');
    await settled(endpoint.id, 2);

    expect(received).toHaveLength(2);
  });

  it('adds name and email only for an endpoint that asked for personal data', async () => {
    const thin = await subscribe('/thin');
    const personal = await subscribe('/personal', true);

    await module.get(Accounts).signUp();
    await settled(thin.id);
    await settled(personal.id);

    expect(JSON.parse(at('/thin')[0].body).data).not.toHaveProperty('user');
    expect(JSON.parse(at('/personal')[0].body).data.user).toEqual({
      firstName: 'Grace',
      name: 'Hopper',
      email: 'grace@example.test',
    });
    expect(at('/thin')).toHaveLength(1);
    expect(at('/personal')).toHaveLength(1);
  });

  it('pauses an endpoint whose creator may no longer read what it sends', async () => {
    const endpoint = await subscribe();
    db.user.rows[0].active = false;

    await module.get(Accounts).signUp();
    const [delivery] = await settled(endpoint.id);

    expect(received).toEqual([]);
    expect(delivery).toMatchObject({ status: 'failed', attempts: 1 });
    await expect(
      module.get(WebhookEndpoints).get(endpoint.id)
    ).resolves.toMatchObject({ enabled: false, disabledReason: 'manual' });
    expect(db.webhookEndpointSettings.rows[0].pausedReason).toContain(
      'inactive'
    );
  });

  it('switches an endpoint off when the receiver answers 410 Gone', async () => {
    statuses = [410];
    const endpoint = await subscribe();

    await module.get(Accounts).signUp();
    await settled(endpoint.id);

    await expect(
      module.get(WebhookEndpoints).get(endpoint.id)
    ).resolves.toMatchObject({ enabled: false, disabledReason: 'gone' });
  });

  it('writes and sends nothing while the feature is off', async () => {
    enabled = false;
    const endpoint = await subscribe();

    await module.get(Accounts).signUp();
    await new Promise(resolve => setTimeout(resolve, 300));

    expect(received).toEqual([]);
    await expect(deliveries(endpoint.id)).resolves.toEqual([]);
  });

  it('keeps signing secrets sealed in the store', async () => {
    const endpoint = await subscribe();

    expect(endpoint.secret).toMatch(/^whsec_/);
    await expect(
      module.get(WebhookEndpoints).getSecret(endpoint.id)
    ).resolves.toBe(endpoint.secret);
  });

  it('offers the subscribe API', () => {
    expect(module.get(WebhookSubscriptionController)).toBeInstanceOf(
      WebhookSubscriptionController
    );
  });

  it('is available to every module without being imported', async () => {
    expect(Reflect.getMetadata('__module:global__', WebhookModule)).toBe(true);
  });

  it('registers the nightly retention and no other schedule', () => {
    const scheduler = module.get(SchedulerRegistry);

    expect(scheduler.getIntervals()).toEqual([]);
    expect([...scheduler.getCronJobs().keys()]).toContain('webhookRetention');
  });
});
