import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import {
  DistributedClaims,
  DistributedCounters,
} from '@wepublish/dragonfly/api';
import { FeaturesService } from '@wepublish/features/api';
import { Webhook } from 'standardwebhooks';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { WebhookDispatcher } from './webhook-dispatcher.service';
import { WebhookEmitter } from './webhook-emitter';
import { WebhookSecrets } from './webhook-secrets';
import { generateWebhookSecret } from './webhook-signer';
import { WebhookModule } from './webhook.module';

type Received = { headers: IncomingMessage['headers']; body: string };

/**
 * The whole path once, through the real module: a business action emits,
 * the dispatcher fans out and sends over HTTP, the receiver verifies the
 * signature with the reference library, fails once, and gets the retry.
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
    })
      .useMocker(token => {
        if (token === DistributedCounters) {
          return { increment: async () => ({ status: 'not-configured' }) };
        }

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

  const emitUserCreated = () =>
    module.get(WebhookEmitter).emit(
      'user.created',
      {
        userId: 'user-1',
        origin: 'signup',
        createdAt: '2026-12-08T09:30:00.000Z',
      },
      { dedupeKey: 'user.created:user-1' }
    );

  it('delivers an emitted event to the receiver, signed', async () => {
    await emitUserCreated();
    await module.get(WebhookDispatcher).tick();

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

  it('retries a failed delivery with the same message id', async () => {
    statuses = [500];

    await emitUserCreated();
    await module.get(WebhookDispatcher).tick();

    expect(db.webhookDelivery.rows[0]).toMatchObject({
      status: 'pending',
      attemptCount: 1,
    });

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(db.webhookDelivery.rows[0].nextAttemptAt);
    await module.get(WebhookDispatcher).tick();

    expect(received).toHaveLength(2);
    expect(received[1].headers['webhook-id']).toBe(
      received[0].headers['webhook-id']
    );
    expect(db.webhookDelivery.rows[0]).toMatchObject({
      status: 'delivered',
      attemptCount: 2,
    });
    expect(db.webhookAttempt.rows.map(row => row.responseStatus)).toEqual([
      500, 200,
    ]);
  });

  it('keeps the event and sends nothing while the feature is off', async () => {
    enabled = false;

    await emitUserCreated();
    await module.get(WebhookDispatcher).tick();

    expect(received).toEqual([]);
    expect(db.webhookEvent.rows).toHaveLength(1);
  });

  it('registers the dispatch interval and the nightly retention', () => {
    const scheduler = module.get(SchedulerRegistry);

    expect(scheduler.getIntervals()).toContain('webhookDispatch');
    expect([...scheduler.getCronJobs().keys()]).toContain('webhookRetention');
  });
});
