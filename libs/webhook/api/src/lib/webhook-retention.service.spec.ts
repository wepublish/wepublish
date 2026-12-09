import { ConfigService } from '@nestjs/config';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import {
  DEFAULT_RETENTION_DAYS,
  WebhookRetentionService,
} from './webhook-retention.service';

const NOW = new Date('2026-12-08T03:00:00.000Z');
const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

describe('WebhookRetentionService', () => {
  let db: FakeWebhookPrisma;
  let claim: ReturnType<typeof vi.fn>;
  let env: Record<string, string>;
  let service: WebhookRetentionService;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);

    db = new FakeWebhookPrisma();
    claim = vi.fn().mockResolvedValue('claimed');
    env = {};
    service = new WebhookRetentionService(
      db.asPrisma(),
      { get: (key: string) => env[key] } as unknown as ConfigService,
      { claim } as unknown as DistributedClaims
    );
  });

  afterEach(() => vi.useRealTimers());

  it('keeps events for 30 days by default', async () => {
    expect(DEFAULT_RETENTION_DAYS).toBe(30);
    db.webhookEvent.add({ type: 'user.created', createdAt: daysAgo(31) });
    const kept = db.webhookEvent.add({
      type: 'user.created',
      createdAt: daysAgo(29),
    });

    await expect(service.pruneNightly()).resolves.toBe(1);

    expect(db.webhookEvent.rows).toEqual([kept]);
  });

  it('takes the number of days from WEBHOOK_RETENTION_DAYS', async () => {
    env['WEBHOOK_RETENTION_DAYS'] = '7';
    db.webhookEvent.add({ type: 'user.created', createdAt: daysAgo(8) });

    await service.pruneNightly();

    expect(db.webhookEvent.rows).toEqual([]);
  });

  it.each(['0', '-3', 'forever'])(
    'falls back to the default for WEBHOOK_RETENTION_DAYS=%s',
    async value => {
      env['WEBHOOK_RETENTION_DAYS'] = value;

      expect(service.retentionDays).toBe(DEFAULT_RETENTION_DAYS);
    }
  );

  it('deletes in batches until nothing old is left', async () => {
    Array.from({ length: 5 }, () =>
      db.webhookEvent.add({ type: 'user.created', createdAt: daysAgo(40) })
    );
    const deleteMany = vi.spyOn(db.webhookEvent, 'deleteMany');

    await expect(service.pruneExpiredEvents(2)).resolves.toBe(5);

    expect(deleteMany).toHaveBeenCalledTimes(3);
    expect(db.webhookEvent.rows).toEqual([]);
  });

  it('leaves the work to the replica that claimed the night', async () => {
    claim.mockResolvedValue('taken');
    db.webhookEvent.add({ type: 'user.created', createdAt: daysAgo(40) });

    await expect(service.pruneNightly()).resolves.toBe(0);

    expect(db.webhookEvent.rows).toHaveLength(1);
    expect(claim).toHaveBeenCalledWith(
      'webhook-retention',
      expect.any(Number),
      expect.anything()
    );
  });

  it.each(['not-configured', 'unavailable'])(
    'still prunes when Dragonfly is %s: deleting twice is harmless',
    async result => {
      claim.mockResolvedValue(result);
      db.webhookEvent.add({ type: 'user.created', createdAt: daysAgo(40) });

      await expect(service.pruneNightly()).resolves.toBe(1);
    }
  );

  // A restart cuts off what was being sent; nothing picks it up again.
  it('marks deliveries a restart left unsent as failed', async () => {
    const hoursAgo = (hours: number) =>
      new Date(NOW.getTime() - hours * 60 * 60 * 1000);
    const event = db.webhookEvent.add({ type: 'user.created' });
    const lost = db.webhookDelivery.add({
      eventId: event.id,
      endpointId: 'endpoint-1',
      modifiedAt: hoursAgo(2),
    });
    const onItsWay = db.webhookDelivery.add({
      eventId: event.id,
      endpointId: 'endpoint-2',
      modifiedAt: hoursAgo(0.1),
    });
    const delivered = db.webhookDelivery.add({
      eventId: event.id,
      endpointId: 'endpoint-3',
      status: 'delivered',
      modifiedAt: hoursAgo(2),
    });

    await service.pruneNightly();

    expect(
      db.webhookDelivery.rows.map(({ id, status }) => [id, status])
    ).toEqual([
      [lost.id, 'failed'],
      [onItsWay.id, 'pending'],
      [delivered.id, 'delivered'],
    ]);
    expect(db.webhookAttempt.rows).toEqual([
      expect.objectContaining({
        deliveryId: lost.id,
        error: expect.stringContaining('restart'),
      }),
    ]);
  });
});
