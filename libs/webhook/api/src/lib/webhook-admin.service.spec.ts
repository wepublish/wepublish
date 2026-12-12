import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { Test, TestingModule } from '@nestjs/testing';
import { WebhookEndpoints } from '@nestjs/webhooks';
import { PrismaClient } from '@prisma/client';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { FeaturesService } from '@wepublish/features/api';
import {
  CanGetArticle,
  CanGetPage,
  CanGetSubscription,
  CanGetUser,
} from '@wepublish/permissions';
import { setLogger } from '@wepublish/utils/api';
import pino from 'pino';
import { Webhook } from 'standardwebhooks';
import { WEBHOOK_EVENTS, WEBHOOK_EVENT_TYPES } from './event-catalogue';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import {
  DEFAULT_MAX_ENDPOINTS,
  WebhookActor,
  WebhookAdminService,
} from './webhook-admin.service';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookSender } from './webhook-sender';
import { WebhookModule } from './webhook.module';

const editor: WebhookActor = {
  userId: 'editor',
  apiTokenId: null,
  permissions: [CanGetArticle.id],
};

const admin: WebhookActor = {
  userId: 'admin',
  apiTokenId: null,
  permissions: [
    CanGetArticle.id,
    CanGetPage.id,
    CanGetSubscription.id,
    CanGetUser.id,
  ],
};

type Received = { path: string; headers: Record<string, string>; body: string };

/**
 * Against the real `@nestjs/webhooks` with its in-memory stores, and a
 * receiver on localhost: what the service promises is what the package then
 * really does.
 */
describe('WebhookAdminService', () => {
  beforeAll(() => setLogger(pino({ level: 'silent' })));
  afterAll(() => setLogger(undefined));

  let server: Server;
  let received: Received[];
  let statuses: number[];
  let base: string;
  let module: TestingModule;
  let db: FakeWebhookPrisma;
  let service: WebhookAdminService;
  const environment = { ...process.env };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        received.push({
          path: req.url ?? '',
          headers: req.headers as Record<string, string>,
          body: Buffer.concat(chunks).toString('utf8'),
        });
        res.writeHead(statuses.shift() ?? 200).end('thanks');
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

  const boot = async (env: Record<string, string> = {}) => {
    await module?.close();
    Object.assign(process.env, env);

    module = await Test.createTestingModule({
      imports: [
        ScheduleModule.forRoot(),
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        WebhookModule,
      ],
    })
      .useMocker(token => {
        if (token === DistributedClaims) {
          return { claim: async () => 'not-configured' };
        }

        if (token === FeaturesService) {
          return { isEnabled: async () => true };
        }

        return undefined;
      })
      .overrideProvider(PrismaClient)
      .useValue(db)
      .compile();
    await module.init();
    service = module.get(WebhookAdminService);
  };

  beforeEach(async () => {
    process.env['APP_ENVIRONMENT'] = 'local';
    process.env['WEBHOOK_ALLOW_PRIVATE_TARGETS'] = 'true';
    process.env['WEBHOOK_STORAGE'] = 'memory';

    received = [];
    statuses = [];
    db = new FakeWebhookPrisma();
    db.userRole.add({
      id: 'admin',
      permissionIDs: admin.permissions,
    });
    db.userRole.add({ id: 'editor', permissionIDs: editor.permissions });
    db.user.add({ id: 'admin', active: true, roleIDs: ['admin'] });
    db.user.add({ id: 'editor', active: true, roleIDs: ['editor'] });

    await boot();
  });

  afterEach(async () => {
    await module.close();
    process.env = { ...environment };
  });

  const input = (change: Record<string, unknown> = {}) => ({
    url: `${base}/hooks`,
    description: 'Newsletter tool',
    eventTypes: ['article.published'],
    includePersonalData: false,
    ...change,
  });

  const create = (
    change: Record<string, unknown> = {},
    actor: WebhookActor = admin
  ) => service.createEndpoint(input(change), actor);

  /** The endpoint's deliveries once none of them is on its way any more. */
  const settled = (endpointId: string, count = 1) =>
    vi.waitFor(
      async () => {
        const { nodes } = await service.deliveries({ endpointId, take: 50 });

        expect(nodes).toHaveLength(count);
        expect(nodes.every(({ status }) => status !== 'pending')).toBe(true);

        return nodes;
      },
      { timeout: 8000, interval: 20 }
    );

  describe('eventTypes', () => {
    it('lists the whole catalogue and says which types the caller may subscribe to', () => {
      const types = service.eventTypes(editor);

      expect(types.map(({ type }) => type)).toEqual([...WEBHOOK_EVENT_TYPES]);
      expect(types.find(({ type }) => type === 'article.published')).toEqual({
        type: 'article.published',
        description: WEBHOOK_EVENTS['article.published'].description,
        permission: CanGetArticle.id,
        permitted: true,
        example: WEBHOOK_EVENTS['article.published'].example,
      });
      expect(
        types.find(({ type }) => type === 'subscription.created')?.permitted
      ).toBe(false);
    });
  });

  describe('createEndpoint', () => {
    it('creates the endpoint for its creator and returns the signing secret once', async () => {
      const { endpoint, secret } = await create({}, editor);

      expect(secret).toMatch(/^whsec_/);
      expect(endpoint).toEqual({
        id: expect.stringMatching(/^ep_/),
        createdAt: expect.any(Date),
        modifiedAt: expect.any(Date),
        url: `${base}/hooks`,
        description: 'Newsletter tool',
        eventTypes: ['article.published'],
        includePersonalData: false,
        status: 'active',
        statusReason: null,
        createdById: 'editor',
        apiTokenId: null,
        failingSince: null,
        notifyUserIds: [],
      });
      expect(JSON.stringify(await service.endpoint(endpoint.id))).not.toContain(
        secret
      );
      expect(db.webhookEndpointSettings.rows).toEqual([
        expect.objectContaining({
          id: endpoint.id,
          createdById: 'editor',
          includePersonalData: false,
        }),
      ]);
    });

    it('lets events flow to the new endpoint at once', async () => {
      const forget = vi.spyOn(
        module.get(WebhookSender),
        'forgetSubscriptions'
      );

      await create();

      expect(forget).toHaveBeenCalled();
    });

    it('remembers the API key an endpoint was registered with', async () => {
      const { endpoint } = await create(
        {},
        { ...admin, apiTokenId: 'token-1' }
      );

      expect(endpoint).toMatchObject({
        createdById: 'admin',
        apiTokenId: 'token-1',
      });
    });

    it('refuses event types the caller may not read', async () => {
      await expect(
        create({ eventTypes: ['subscription.created'] }, editor)
      ).rejects.toThrow(ForbiddenException);
      await expect(service.endpoints()).resolves.toEqual([]);
    });

    it('refuses personal data to a caller who may not read users', async () => {
      await expect(
        create({ includePersonalData: true }, editor)
      ).rejects.toThrow(ForbiddenException);
    });

    it('gives an endpoint with personal data messages of its own', async () => {
      const { endpoint } = await create({ includePersonalData: true });

      expect(endpoint.includePersonalData).toBe(true);
      await expect(
        module.get(WebhookEndpoints).get(endpoint.id)
      ).resolves.toMatchObject({ tenant: 'personal' });
    });

    it.each([
      ['no event type', { eventTypes: [] }],
      ['an unknown event type', { eventTypes: ['article.exploded'] }],
      ['an address that is not a URL', { url: 'not a url' }],
    ])('refuses %s', async (_what, change) => {
      await expect(create(change)).rejects.toThrow(BadRequestException);
      expect(db.webhookEndpointSettings.rows).toEqual([]);
    });

    it('refuses an address that is not public https where that is not allowed', async () => {
      await boot({ WEBHOOK_ALLOW_PRIVATE_TARGETS: 'false' });

      await expect(create()).rejects.toThrow(BadRequestException);
      await expect(
        create({ url: 'http://receiver.example/hooks' })
      ).rejects.toThrow(BadRequestException);
      await expect(
        create({ url: 'https://receiver.example/hooks' })
      ).resolves.toBeDefined();
    });

    it('stores each event type once', async () => {
      const { endpoint } = await create({
        eventTypes: ['article.published', 'article.published'],
      });

      expect(endpoint.eventTypes).toEqual(['article.published']);
    });

    // Every Zap of an integration is an endpoint of its own.
    it('stops at fifty endpoints', async () => {
      expect(DEFAULT_MAX_ENDPOINTS).toBe(50);

      for (let count = 0; count < DEFAULT_MAX_ENDPOINTS; count++) {
        await create();
      }

      await expect(create()).rejects.toThrow(BadRequestException);
      await expect(service.endpoints()).resolves.toHaveLength(
        DEFAULT_MAX_ENDPOINTS
      );
    });

    it('takes the limit from WEBHOOK_MAX_ENDPOINTS', async () => {
      await boot({ WEBHOOK_MAX_ENDPOINTS: '1' });

      await create();

      await expect(create()).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateEndpoint', () => {
    it('changes what was given and leaves the rest', async () => {
      const { endpoint } = await create();

      const updated = await service.updateEndpoint(
        endpoint.id,
        { description: 'CRM' },
        admin
      );

      expect(updated).toMatchObject({
        id: endpoint.id,
        description: 'CRM',
        url: endpoint.url,
        eventTypes: ['article.published'],
      });
    });

    it('refuses to add an event type the caller may not read, but keeps those already there', async () => {
      const { endpoint } = await create({
        eventTypes: ['subscription.created'],
      });

      await expect(
        service.updateEndpoint(
          endpoint.id,
          { eventTypes: ['subscription.created', 'subscription.cancelled'] },
          editor
        )
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.updateEndpoint(
          endpoint.id,
          { eventTypes: ['subscription.created', 'article.published'] },
          editor
        )
      ).resolves.toMatchObject({
        eventTypes: ['subscription.created', 'article.published'],
      });
    });

    it('checks a new URL', async () => {
      const { endpoint } = await create();

      await expect(
        service.updateEndpoint(endpoint.id, { url: 'not a url' }, admin)
      ).rejects.toThrow(BadRequestException);
    });

    it('does not know an endpoint that is not there', async () => {
      await expect(
        service.updateEndpoint('ep_missing', { description: 'x' }, admin)
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deleteEndpoint', () => {
    it('removes the endpoint and what We.Publish keeps about it', async () => {
      const { endpoint } = await create();

      await expect(service.deleteEndpoint(endpoint.id)).resolves.toMatchObject(
        { id: endpoint.id }
      );

      await expect(service.endpoints()).resolves.toEqual([]);
      expect(db.webhookEndpointSettings.rows).toEqual([]);
    });

    it('keeps its deliveries in the log, without an endpoint', async () => {
      const { endpoint } = await create();
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id);

      await service.deleteEndpoint(endpoint.id);

      const [delivery] = await settled(endpoint.id);

      expect(delivery).toMatchObject({
        endpointId: endpoint.id,
        endpoint: null,
      });
    });
  });

  describe('pauseEndpoint', () => {
    it('stops sending', async () => {
      const { endpoint } = await create();

      await expect(service.pauseEndpoint(endpoint.id)).resolves.toMatchObject({
        status: 'paused',
        statusReason: null,
      });
      await expect(
        module.get(WebhookEndpoints).get(endpoint.id)
      ).resolves.toMatchObject({ enabled: false });
    });

    it('leaves a switched-off endpoint switched off', async () => {
      statuses = [410];
      const { endpoint } = await create();
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id);

      await expect(service.endpoint(endpoint.id)).resolves.toMatchObject({
        status: 'disabled',
        statusReason: expect.stringContaining('410'),
      });
      await expect(service.pauseEndpoint(endpoint.id)).rejects.toThrow(
        BadRequestException
      );
    });
  });

  describe('an endpoint whose creator lost access', () => {
    it('is shown as paused, with the reason', async () => {
      const { endpoint } = await create({}, editor);
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id);
      db.user.rows
        .filter(({ id }) => id === 'editor')
        .forEach(user => (user['active'] = false));
      module.get(WebhookEndpointAccess).forget(endpoint.id);

      await service.sendTestEvent(endpoint.id, 'article.published');
      const [refused] = await settled(endpoint.id, 2);

      expect(received).toHaveLength(1);
      expect(refused).toMatchObject({
        status: 'failed',
        failureReason: 'rejected',
        lastError: expect.stringContaining('inactive'),
        // Logged as an attempt that got no answer: nothing left the system.
        attempts: [
          {
            responseStatus: null,
            error: expect.stringContaining('inactive'),
          },
        ],
      });
      await expect(service.endpoint(endpoint.id)).resolves.toMatchObject({
        status: 'paused',
        statusReason: expect.stringContaining('inactive'),
      });
    });
  });

  describe('resumeEndpoint', () => {
    it('switches a paused endpoint on again', async () => {
      const { endpoint } = await create();
      await service.pauseEndpoint(endpoint.id);

      await expect(service.resumeEndpoint(endpoint.id)).resolves.toMatchObject(
        { status: 'active', statusReason: null }
      );

      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id);

      expect(received).toHaveLength(1);
    });

    it('forgets why the system paused it', async () => {
      const { endpoint } = await create();
      await service.pauseEndpoint(endpoint.id);
      db.webhookEndpointSettings.rows[0]['pausedReason'] = 'lost access';

      await expect(service.endpoint(endpoint.id)).resolves.toMatchObject({
        status: 'paused',
        statusReason: 'lost access',
      });
      await expect(service.resumeEndpoint(endpoint.id)).resolves.toMatchObject(
        { status: 'active', statusReason: null }
      );
      expect(db.webhookEndpointSettings.rows[0]['pausedReason']).toBeNull();
    });

    it('switches an endpoint on again that was switched off after failing', async () => {
      statuses = [410];
      const { endpoint } = await create();
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id);

      await expect(service.resumeEndpoint(endpoint.id)).resolves.toMatchObject(
        { status: 'active', statusReason: null, failingSince: null }
      );
    });
  });

  describe('rotateSecret', () => {
    it('returns a new secret and keeps signing with the old one for a while', async () => {
      const { endpoint, secret: first } = await create();

      const { secret: second, endpoint: rotated } = await service.rotateSecret(
        endpoint.id
      );

      expect(second).toMatch(/^whsec_/);
      expect(second).not.toBe(first);
      expect(rotated.id).toBe(endpoint.id);

      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id);

      const [{ body, headers }] = received;

      expect(() => new Webhook(first).verify(body, headers)).not.toThrow();
      expect(() => new Webhook(second).verify(body, headers)).not.toThrow();
    });

    it('does not know an endpoint that is not there', async () => {
      await expect(service.rotateSecret('ep_missing')).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('sendTestEvent', () => {
    it('sends the example of an event type to this endpoint only, signed like any message', async () => {
      const { endpoint, secret } = await create();
      const other = await create({ url: `${base}/other` });

      const queued = await service.sendTestEvent(
        endpoint.id,
        'article.published'
      );

      expect(queued).toMatchObject({
        endpointId: endpoint.id,
        event: {
          type: 'article.published',
          isTest: true,
          payload: WEBHOOK_EVENTS['article.published'].example,
        },
      });

      const [delivery] = await settled(endpoint.id);

      expect(delivery).toMatchObject({
        id: queued.id,
        status: 'succeeded',
        messageId: queued.messageId,
      });
      expect(received.map(({ path }) => path)).toEqual(['/hooks']);
      expect(received[0].headers['webhook-id']).toBe(queued.messageId);
      expect(
        new Webhook(secret).verify(received[0].body, received[0].headers)
      ).toEqual({
        type: 'article.published',
        timestamp: expect.any(String),
        data: WEBHOOK_EVENTS['article.published'].example,
      });
      await expect(
        service.deliveries({ endpointId: other.endpoint.id })
      ).resolves.toMatchObject({ nodes: [] });
    });

    it('shows an endpoint with personal data what a user looks like', async () => {
      const { endpoint } = await create({
        eventTypes: ['subscription.created'],
        includePersonalData: true,
      });

      const { event } = await service.sendTestEvent(
        endpoint.id,
        'subscription.created'
      );

      expect(event.payload).toMatchObject({
        ...WEBHOOK_EVENTS['subscription.created'].example,
        user: {
          firstName: expect.any(String),
          name: expect.any(String),
          email: expect.stringContaining('@'),
        },
      });
    });

    it('only sends what the endpoint subscribes to', async () => {
      const { endpoint } = await create();

      await expect(
        service.sendTestEvent(endpoint.id, 'page.published')
      ).rejects.toThrow(BadRequestException);
    });

    it('needs an endpoint that is switched on', async () => {
      const { endpoint } = await create();
      await service.pauseEndpoint(endpoint.id);

      await expect(
        service.sendTestEvent(endpoint.id, 'article.published')
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('redeliver', () => {
    it.each([
      ['failed', 500],
      ['succeeded', 200],
    ])(
      'sends a %s delivery again, with the same message id',
      async (status, answer) => {
        statuses = [answer];
        const { endpoint } = await create();
        await service.sendTestEvent(endpoint.id, 'article.published');
        const [first] = await settled(endpoint.id);

        expect(first.status).toBe(status);

        await service.redeliver(first.id);
        await vi.waitFor(() => expect(received).toHaveLength(2), {
          timeout: 8000,
        });
        const [again] = await settled(endpoint.id);

        expect(again).toMatchObject({ id: first.id, status: 'succeeded' });
        expect(again.attempts).toHaveLength(2);
        expect(received[1].headers['webhook-id']).toBe(first.messageId);
      }
    );

    it('refuses for an endpoint that is not switched on', async () => {
      statuses = [500];
      const { endpoint } = await create();
      await service.sendTestEvent(endpoint.id, 'article.published');
      const [failed] = await settled(endpoint.id);
      await service.pauseEndpoint(endpoint.id);

      await expect(service.redeliver(failed.id)).rejects.toThrow(
        BadRequestException
      );
    });

    it('refuses for an endpoint that was deleted', async () => {
      const { endpoint } = await create();
      await service.sendTestEvent(endpoint.id, 'article.published');
      const [delivery] = await settled(endpoint.id);
      await service.deleteEndpoint(endpoint.id);

      await expect(service.redeliver(delivery.id)).rejects.toThrow(
        BadRequestException
      );
    });

    it('does not know a delivery that is not there', async () => {
      await expect(service.redeliver('dlv_missing')).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('redeliverFailed', () => {
    it('sends the failed deliveries of one endpoint since a moment again', async () => {
      statuses = [500, 200, 500];
      const { endpoint } = await create();
      const other = await create({ url: `${base}/other` });

      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id, 1);
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id, 2);
      await service.sendTestEvent(other.endpoint.id, 'article.published');
      await settled(other.endpoint.id);

      await expect(
        service.redeliverFailed(endpoint.id, new Date(Date.now() + 60_000))
      ).resolves.toBe(0);
      await expect(
        service.redeliverFailed(endpoint.id, new Date(0))
      ).resolves.toBe(1);

      await vi.waitFor(() => expect(received).toHaveLength(4), {
        timeout: 8000,
      });
      const deliveries = await settled(endpoint.id, 2);

      expect(deliveries.map(({ status }) => status)).toEqual([
        'succeeded',
        'succeeded',
      ]);
      await expect(settled(other.endpoint.id)).resolves.toMatchObject([
        { status: 'failed' },
      ]);
    });

    it('refuses for an endpoint that is not switched on', async () => {
      const { endpoint } = await create();
      await service.pauseEndpoint(endpoint.id);

      await expect(
        service.redeliverFailed(endpoint.id, new Date(0))
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('deliveries', () => {
    it('lists the newest first, with message and attempts', async () => {
      statuses = [200, 500];
      const { endpoint } = await create({
        eventTypes: ['article.published', 'page.published'],
      });
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id, 1);
      await service.sendTestEvent(endpoint.id, 'page.published');
      const [newest, oldest] = await settled(endpoint.id, 2);

      expect(oldest).toMatchObject({
        status: 'succeeded',
        failureReason: null,
        attemptCount: 1,
        completedAt: expect.any(Date),
        createdAt: expect.any(Date),
        endpoint: { id: endpoint.id, url: endpoint.url },
        event: { type: 'article.published', id: oldest.messageId },
        attempts: [
          {
            id: expect.any(String),
            startedAt: expect.any(Date),
            durationMs: expect.any(Number),
            responseStatus: 200,
            responseBody: 'thanks',
            error: null,
          },
        ],
      });
      expect(newest).toMatchObject({
        status: 'failed',
        failureReason: 'exhausted',
        event: { type: 'page.published' },
        attempts: [{ responseStatus: 500 }],
      });
    });

    it('filters by endpoint, event type and status', async () => {
      statuses = [200, 500];
      const { endpoint } = await create({
        eventTypes: ['article.published', 'page.published'],
      });
      const other = await create({ url: `${base}/other` });
      await service.sendTestEvent(endpoint.id, 'article.published');
      await settled(endpoint.id, 1);
      await service.sendTestEvent(endpoint.id, 'page.published');
      await settled(endpoint.id, 2);
      await service.sendTestEvent(other.endpoint.id, 'article.published');
      await settled(other.endpoint.id);

      const types = async (filter: Parameters<typeof service.deliveries>[0]) =>
        (await service.deliveries(filter)).nodes.map(
          ({ event, endpointId }) => `${event.type}@${endpointId}`
        );

      await expect(types({})).resolves.toHaveLength(3);
      await expect(types({ endpointId: other.endpoint.id })).resolves.toEqual([
        `article.published@${other.endpoint.id}`,
      ]);
      await expect(
        types({ endpointId: endpoint.id, eventType: 'page.published' })
      ).resolves.toEqual([`page.published@${endpoint.id}`]);
      await expect(
        types({ endpointId: endpoint.id, status: 'succeeded' as never })
      ).resolves.toEqual([`article.published@${endpoint.id}`]);
    });

    // The package's log cannot be counted: the total is what is known.
    it('pages, and says whether there is more', async () => {
      const { endpoint } = await create();

      for (let count = 1; count <= 3; count++) {
        await service.sendTestEvent(endpoint.id, 'article.published');
        await settled(endpoint.id, count);
      }

      const first = await service.deliveries({ take: 2 });
      const second = await service.deliveries({ take: 2, skip: 2 });

      expect(first.nodes).toHaveLength(2);
      expect(first.pageInfo).toMatchObject({
        hasPreviousPage: false,
        hasNextPage: true,
      });
      expect(first.totalCount).toBe(3);
      expect(second.nodes).toHaveLength(1);
      expect(second.pageInfo).toMatchObject({
        hasPreviousPage: true,
        hasNextPage: false,
      });
      expect(second.totalCount).toBe(3);
      expect(
        new Set([...first.nodes, ...second.nodes].map(({ id }) => id)).size
      ).toBe(3);
    });

    it('reads one delivery', async () => {
      const { endpoint } = await create();
      const { id } = await service.sendTestEvent(
        endpoint.id,
        'article.published'
      );

      await expect(service.delivery(id)).resolves.toMatchObject({ id });
      await expect(service.delivery('dlv_missing')).rejects.toThrow(
        NotFoundException
      );
    });
  });

  describe('instanceName', () => {
    it.each([
      ['https://www.example.ch/', 'www.example.ch'],
      ['https://example.ch:8443/path', 'example.ch:8443'],
      ['not an address', 'We.Publish'],
      ['', 'We.Publish'],
    ])('reads %s as %s', async (websiteUrl, name) => {
      await boot({ WEBSITE_URL: websiteUrl });

      expect(service.instanceName()).toBe(name);
    });
  });

  describe('deleteEndpointOfKey', () => {
    const ofKey = (apiTokenId: string | null) =>
      create({}, { ...admin, apiTokenId });

    it('removes an endpoint the key registered', async () => {
      const { endpoint } = await ofKey('key-1');

      await service.deleteEndpointOfKey(endpoint.id, 'key-1');

      await expect(service.endpoints()).resolves.toEqual([]);
      expect(db.webhookEndpointSettings.rows).toEqual([]);
    });

    it.each([
      ['another key', 'key-2'],
      ['a person in the editor', null],
    ])('does not know an endpoint set up by %s', async (_who, apiTokenId) => {
      const { endpoint } = await ofKey(apiTokenId);

      await expect(
        service.deleteEndpointOfKey(endpoint.id, 'key-1')
      ).rejects.toThrow(NotFoundException);
      await expect(service.endpoints()).resolves.toHaveLength(1);
    });

    it('does not know an endpoint that is gone', async () => {
      await expect(
        service.deleteEndpointOfKey('ep_missing', 'key-1')
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('eventSamples', () => {
    /** A real message of the type, sent to every endpoint that listens. */
    const happen = async (
      type: 'article.published' | 'user.created',
      data: Record<string, unknown>,
      key: string
    ) =>
      module
        .get(WebhookSender)
        .dispatch(type, data as never, { dedupeKey: `${type}:${key}` });

    const article = (articleId: string) => ({
      ...WEBHOOK_EVENTS['article.published'].example,
      articleId,
    });
    const signedUp = {
      ...WEBHOOK_EVENTS['user.created'].example,
      userId: 'reader',
    };

    it('returns the three newest messages of the type as they were sent, without test events', async () => {
      const { endpoint } = await create({
        eventTypes: ['article.published', 'page.published'],
      });

      for (const [index, id] of ['a1', 'a2', 'a3', 'a4'].entries()) {
        await happen('article.published', article(id), id);
        await settled(endpoint.id, index + 1);
      }

      await service.sendTestEvent(endpoint.id, 'article.published');
      await service.sendTestEvent(endpoint.id, 'page.published');
      await settled(endpoint.id, 6);

      const samples = await service.eventSamples(
        'article.published',
        false,
        editor
      );

      expect(samples.map(({ data }) => data['articleId'])).toEqual([
        'a4',
        'a3',
        'a2',
      ]);
      expect(samples[0]).toEqual({
        id: received[3].headers['webhook-id'],
        type: 'article.published',
        timestamp: JSON.parse(received[3].body).timestamp,
        data: article('a4'),
      });
    });

    it('falls back to the catalogue example while nothing was sent', async () => {
      await expect(
        service.eventSamples('article.published', false, editor)
      ).resolves.toEqual([
        {
          id: 'msg_example',
          type: 'article.published',
          timestamp: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
          data: WEBHOOK_EVENTS['article.published'].example,
        },
      ]);
    });

    describe('with personal data', () => {
      const reader = {
        firstName: 'Ada',
        name: 'Lovelace',
        email: 'ada@example.test',
      };

      beforeEach(() => {
        db.user.add({ id: 'reader', ...reader });
      });

      it('shows one fact once, though it went out in both forms', async () => {
        const thin = await create({ eventTypes: ['user.created'] });
        const personal = await create({
          url: `${base}/personal`,
          eventTypes: ['user.created'],
          includePersonalData: true,
        });

        await happen('user.created', signedUp, 'reader');
        await settled(thin.endpoint.id);
        await settled(personal.endpoint.id);

        const withData = await service.eventSamples('user.created', true, admin);
        const without = await service.eventSamples(
          'user.created',
          false,
          admin
        );

        expect(withData.map(({ data }) => data)).toEqual([
          { ...signedUp, user: reader },
        ]);
        expect(without.map(({ data }) => data)).toEqual([signedUp]);
      });

      it('adds name and email to a message that went out without them', async () => {
        const { endpoint } = await create({ eventTypes: ['user.created'] });

        await happen('user.created', signedUp, 'reader');
        await settled(endpoint.id);

        const [sample] = await service.eventSamples('user.created', true, admin);

        expect(sample.data).toEqual({ ...signedUp, user: reader });
      });

      it('leaves name and email out of a message that went out with them', async () => {
        const { endpoint } = await create({
          eventTypes: ['user.created'],
          includePersonalData: true,
        });

        await happen('user.created', signedUp, 'reader');
        await settled(endpoint.id);

        const [sample] = await service.eventSamples(
          'user.created',
          false,
          admin
        );

        expect(sample.data).toEqual(signedUp);
      });

      it('shows the personal fields in the fallback example too', async () => {
        const [sample] = await service.eventSamples('user.created', true, admin);

        expect(sample.data).toEqual({
          ...WEBHOOK_EVENTS['user.created'].example,
          user: {
            firstName: expect.any(String),
            name: expect.any(String),
            email: expect.stringContaining('@'),
          },
        });
      });
    });

    it('refuses a type the caller may not read', async () => {
      await expect(
        service.eventSamples('subscription.created', false, editor)
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuses personal data to a caller who may not read users', async () => {
      await expect(
        service.eventSamples('article.published', true, editor)
      ).rejects.toThrow(ForbiddenException);
    });

    it('refuses a type that does not exist', async () => {
      await expect(
        service.eventSamples('article.exploded', false, admin)
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('who is told when an endpoint stops sending', () => {
    beforeEach(() => {
      db.user.add({ id: 'second-admin', active: true, roleIDs: ['admin'] });
      db.user.add({ id: 'former-admin', active: false, roleIDs: ['admin'] });
    });

    it('is nobody besides the creator unless chosen', async () => {
      const { endpoint } = await create();

      expect(endpoint.notifyUserIds).toEqual([]);
    });

    it('is whoever was chosen when the endpoint was created, each once', async () => {
      const { endpoint } = await create({
        notifyUserIds: ['second-admin', 'admin', 'second-admin'],
      });

      expect(endpoint.notifyUserIds).toEqual(['second-admin', 'admin']);
      await expect(service.endpoint(endpoint.id)).resolves.toMatchObject({
        notifyUserIds: ['second-admin', 'admin'],
      });
    });

    it.each([
      ['may not see webhooks', 'editor'],
      ['is inactive', 'former-admin'],
      ['does not exist', 'nobody'],
    ])('refuses to choose someone who %s', async (_, userId) => {
      await expect(create({ notifyUserIds: [userId] })).rejects.toThrow(
        BadRequestException
      );
      await expect(service.endpoints()).resolves.toEqual([]);
    });

    it('can be changed later', async () => {
      const { endpoint } = await create({ notifyUserIds: ['admin'] });

      await expect(
        service.updateEndpoint(
          endpoint.id,
          { notifyUserIds: ['second-admin'] },
          admin
        )
      ).resolves.toMatchObject({ notifyUserIds: ['second-admin'] });

      await expect(
        service.updateEndpoint(endpoint.id, { notifyUserIds: [] }, admin)
      ).resolves.toMatchObject({ notifyUserIds: [] });
    });

    it('stays as it is when a change does not mention it', async () => {
      const { endpoint } = await create({ notifyUserIds: ['admin'] });

      await expect(
        service.updateEndpoint(endpoint.id, { description: 'CRM' }, admin)
      ).resolves.toMatchObject({ notifyUserIds: ['admin'] });
    });

    it('keeps someone chosen earlier who may no longer be chosen, but adds no such person', async () => {
      const { endpoint } = await create({ notifyUserIds: ['second-admin'] });
      db.user.rows
        .filter(({ id }) => id === 'second-admin')
        .forEach(row => (row.active = false));

      await expect(
        service.updateEndpoint(
          endpoint.id,
          { notifyUserIds: ['second-admin', 'admin'] },
          admin
        )
      ).resolves.toMatchObject({ notifyUserIds: ['second-admin', 'admin'] });

      await expect(
        service.updateEndpoint(
          endpoint.id,
          { notifyUserIds: ['former-admin'] },
          admin
        )
      ).rejects.toThrow(BadRequestException);
    });

    it('offers the active users who may see webhooks', async () => {
      await expect(service.notifiableUserIds()).resolves.toEqual([
        'admin',
        'second-admin',
      ]);
    });
  });

  describe('endpoints', () => {
    it('lists the newest first', async () => {
      const first = await create();
      await new Promise(resolve => setTimeout(resolve, 5));
      const second = await create({ url: `${base}/second` });

      await expect(service.endpoints()).resolves.toMatchObject([
        { id: second.endpoint.id },
        { id: first.endpoint.id },
      ]);
    });

    it('does not know an endpoint that is not there', async () => {
      await expect(service.endpoint('ep_missing')).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
