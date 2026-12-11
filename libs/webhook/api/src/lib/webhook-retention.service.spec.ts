import { ConfigService } from '@nestjs/config';
import { WebhookDeliveries } from '@nestjs/webhooks';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import {
  DEFAULT_RETENTION_DAYS,
  WebhookRetentionService,
} from './webhook-retention.service';

describe('WebhookRetentionService', () => {
  let prune: ReturnType<typeof vi.fn>;
  let claim: ReturnType<typeof vi.fn>;
  let env: Record<string, string>;
  let service: WebhookRetentionService;

  beforeEach(() => {
    prune = vi.fn().mockResolvedValue(3);
    claim = vi.fn().mockResolvedValue('claimed');
    env = {};
    service = new WebhookRetentionService(
      { prune } as unknown as WebhookDeliveries,
      { get: (key: string) => env[key] } as unknown as ConfigService,
      { claim } as unknown as DistributedClaims
    );
  });

  it('deletes finished deliveries older than 30 days by default', async () => {
    expect(DEFAULT_RETENTION_DAYS).toBe(30);

    await expect(service.pruneNightly()).resolves.toBe(3);

    expect(prune).toHaveBeenCalledWith('30d');
  });

  it('takes the number of days from WEBHOOK_RETENTION_DAYS', async () => {
    env['WEBHOOK_RETENTION_DAYS'] = '7';

    await service.pruneNightly();

    expect(prune).toHaveBeenCalledWith('7d');
  });

  it.each(['0', '-3', 'forever'])(
    'falls back to the default for WEBHOOK_RETENTION_DAYS=%s',
    async value => {
      env['WEBHOOK_RETENTION_DAYS'] = value;

      await service.pruneNightly();

      expect(prune).toHaveBeenCalledWith('30d');
    }
  );

  it('leaves the night to the replica that claimed it', async () => {
    claim.mockResolvedValue('taken');

    await expect(service.pruneNightly()).resolves.toBe(0);

    expect(prune).not.toHaveBeenCalled();
  });

  it('prunes without Dragonfly too', async () => {
    claim.mockResolvedValue('not-configured');

    await service.pruneNightly();

    expect(prune).toHaveBeenCalledTimes(1);
  });
});
