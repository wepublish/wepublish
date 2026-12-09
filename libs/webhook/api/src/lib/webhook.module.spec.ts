import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import { Injectable } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { FeaturesService } from '@wepublish/features/api';
import { Webhook } from 'standardwebhooks';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { WebhookSecrets } from './webhook-secrets';
import { generateWebhookSecret } from './webhook-signer';
import { WebhookSender } from './webhook-sender';
import { Webhook as SendsWebhook, WebhookContext } from './webhook.decorator';
import { WebhookModule } from './webhook.module';

type Received = { headers: IncomingMessage['headers']; body: string };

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
  async signUp() {
    return { id: 'user-1' };
  }
}

/**
 * The whole path once, through the real module: a decorated business method
 * runs, the sender posts over HTTP, and the receiver verifies the signature
 * with the reference library.
 */
describe('WebhookModule', () => {
  let server: Server;
  let received: Received[];
  let statuses: number[];
  let module: TestingModule;
  let db: FakeWebhookPrisma;
  let enabled: boolean;
  const secret = generateWebhookSecret();
  const environment = { ...process.env };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        received.push({
          headers: req.headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res.writeHead(statuses.shift() ?? 200).end();
      });
    });
    await new Promise<void>(resolve =>
      server.listen(0, '127.0.0.1', () => resolve())
    );
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  beforeEach(async () => {
    process.env['APP_ENVIRONMENT'] = 'local';
    process.env['WEBHOOK_ALLOW_PRIVATE_TARGETS'] = 'true';
    process.env['APP_SECRET_KEY'] = 'a-secret-key-for-this-spec-only';

    received = [];
    statuses = [];
    enabled = true;
    db = new FakeWebhookPrisma();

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
    // The schedules are registered when the application starts.
    await module.init();

    db.user.add({ id: 'admin', active: true, roleIDs: ['admin'] });
    db.userRole.add({ id: 'admin', permissionIDs: [] });
    db.webhookEndpoint.add({
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`,
      eventTypes: ['user.created'],
      secret: module.get(WebhookSecrets).encrypt(secret),
    });
  });

  afterEach(async () => {
    await module.close();
    process.env = { ...environment };
    vi.useRealTimers();
  });

  /** Runs the business method and waits until its webhook was sent. */
  const signUp = async () => {
    await module.get(Accounts).signUp();
    await new Promise(resolve => setImmediate(resolve));
    await module.get(WebhookSender).idle();
  };

  it('delivers the webhook of a decorated method to the receiver, signed', async () => {
    await signUp();

    expect(received).toHaveLength(1);
    expect(
      new Webhook(secret).verify(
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
    expect(db.webhookDelivery.rows[0].status).toBe('delivered');
  });

  it('logs a refused message as failed and does not send it again', async () => {
    statuses = [500];

    await signUp();

    expect(received).toHaveLength(1);
    expect(db.webhookDelivery.rows[0].status).toBe('failed');
    expect(db.webhookAttempt.rows.map(row => row.responseStatus)).toEqual([
      500,
    ]);
  });

  it('records and sends nothing while the feature is off', async () => {
    enabled = false;

    await signUp();

    expect(received).toEqual([]);
    expect(db.webhookEvent.rows).toEqual([]);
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
