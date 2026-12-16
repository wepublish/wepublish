import type { Mock } from 'vitest';
import {
  NonRetryableWebhookError,
  WebhookEndpoints,
  WebhookRequest,
  WebhookTransport,
} from '@nestjs/webhooks';
import { FakeWebhookPrisma } from './testing/fake-webhook-prisma';
import { WebhookAccessTransport } from './webhook-access.transport';
import { WebhookEndpointAccess } from './webhook-endpoint-access';
import { WebhookNotifier } from './webhook-notifier';

const request: WebhookRequest = {
  url: 'https://hooks.example.test/a',
  headers: { 'webhook-id': 'msg_1' },
  body: '{}',
  endpointId: 'ep_1',
  deliveryId: 'dlv_1',
  messageId: 'msg_1',
  type: 'user.created',
};
const options = { signal: new AbortController().signal, attempt: 1 };
const answer = { statusCode: 200, headers: {}, body: 'ok' };

describe('WebhookAccessTransport', () => {
  let db: FakeWebhookPrisma;
  let check: Mock;
  let forget: Mock;
  let update: Mock;
  let paused: Mock;
  let send: Mock;
  let transport: WebhookAccessTransport;

  beforeEach(() => {
    db = new FakeWebhookPrisma();
    db.webhookEndpointSettings.add({ id: 'ep_1', createdById: 'creator' });
    check = vi.fn().mockResolvedValue({ allowed: true });
    forget = vi.fn();
    update = vi.fn().mockResolvedValue({});
    paused = vi.fn().mockResolvedValue(undefined);
    send = vi.fn().mockResolvedValue(answer);
    transport = new WebhookAccessTransport(
      db.asPrisma(),
      { check, forget } as unknown as WebhookEndpointAccess,
      { update } as unknown as WebhookEndpoints,
      { endpointPaused: paused } as unknown as WebhookNotifier
    );
    transport.http = { send } as unknown as WebhookTransport;
  });

  it('sends when the creator of the endpoint may read the event', async () => {
    await expect(transport.send(request, options)).resolves.toBe(answer);

    expect(check).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'ep_1', createdById: 'creator' }),
      'user.created'
    );
    expect(send).toHaveBeenCalledWith(request, options);
  });

  describe('when the creator may no longer read it', () => {
    const reason = 'The user who created the endpoint is inactive.';

    beforeEach(() => check.mockResolvedValue({ allowed: false, reason }));

    it('sends nothing and fails the delivery without a retry', async () => {
      await expect(transport.send(request, options)).rejects.toBeInstanceOf(
        NonRetryableWebhookError
      );
      await expect(transport.send(request, options)).rejects.toThrow(reason);

      expect(send).not.toHaveBeenCalled();
    });

    it('pauses the endpoint, says why, and tells its owner', async () => {
      await transport.send(request, options).catch(() => undefined);

      expect(update).toHaveBeenCalledWith('ep_1', { enabled: false });
      expect(db.webhookEndpointSettings.rows[0].pausedReason).toBe(reason);
      expect(paused).toHaveBeenCalledWith(
        { id: 'ep_1', url: request.url, createdById: 'creator' },
        reason
      );
      expect(forget).toHaveBeenCalledWith('ep_1');
    });
  });

  // An endpoint nobody answers for must not send.
  it('refuses an endpoint We.Publish knows nothing about', async () => {
    db.webhookEndpointSettings.rows = [];

    await expect(transport.send(request, options)).rejects.toBeInstanceOf(
      NonRetryableWebhookError
    );

    expect(send).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith('ep_1', { enabled: false });
  });
});
