import { PrismaClient } from '@prisma/client';
import { SecretCrypto } from '@wepublish/settings/api';
import { NewsletterRelayEventsService } from './newsletter-relay-events.service';
import { NewsletterWebhookController } from './newsletter-webhook.controller';

const BODY = [
  {
    event: 'delivered',
    'message-id': '<m@r>',
    ts_event: 1,
    'X-Mailin-custom': 'd1',
  },
  {
    event: 'spam',
    'message-id': '<m@r>',
    ts_event: 2,
    'X-Mailin-custom': 'd1',
  },
];

describe('NewsletterWebhookController', () => {
  let prisma: {
    settingNewsletterSender: {
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let events: { apply: ReturnType<typeof vi.fn> };
  let controller: NewsletterWebhookController;
  let res: {
    status: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.stubEnv('APP_SECRET_KEY', 's'.repeat(32));
    prisma = {
      settingNewsletterSender: {
        findUnique: vi.fn(async () => ({
          id: 'sender-1',
          webhookSecret: new SecretCrypto().encrypt('hook-key'),
        })),
        update: vi.fn(async () => undefined),
      },
    };
    events = { apply: vi.fn(async () => true) };
    controller = new NewsletterWebhookController(
      prisma as unknown as PrismaClient,
      events as unknown as NewsletterRelayEventsService
    );
    res = { status: vi.fn().mockReturnThis(), send: vi.fn().mockReturnThis() };
  });

  afterEach(() => vi.unstubAllEnvs());

  it('applies every event, notes the call and answers 200', async () => {
    await controller.receive('sender-1', 'hook-key', BODY, res as never);

    expect(events.apply).toHaveBeenCalledTimes(2);
    expect(prisma.settingNewsletterSender.update).toHaveBeenCalledWith({
      where: { id: 'sender-1' },
      data: { lastWebhookAt: expect.any(Date) },
    });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it.each([
    ['a wrong key', 'falsch'],
    ['no key', undefined],
  ])('answers 401 to %s and writes nothing', async (_name, key) => {
    await controller.receive('sender-1', key, BODY, res as never);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(events.apply).not.toHaveBeenCalled();
    expect(prisma.settingNewsletterSender.update).not.toHaveBeenCalled();
  });

  it('answers 401 while the sender has no secret, or there is no such sender', async () => {
    prisma.settingNewsletterSender.findUnique.mockResolvedValueOnce({
      id: 'sender-1',
      webhookSecret: null,
    });
    await controller.receive('sender-1', 'hook-key', BODY, res as never);
    prisma.settingNewsletterSender.findUnique.mockResolvedValueOnce(null);
    await controller.receive('nope', 'hook-key', BODY, res as never);

    expect(res.status.mock.calls).toEqual([[401], [401]]);
  });

  it('answers 200 to a payload it cannot use', async () => {
    await controller.receive('sender-1', 'hook-key', 'kaputt', res as never);

    expect(events.apply).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  // Brevo retries a 429 and drops the event for good on any other answer;
  // newsletters have no poll to fall back on (§6.8).
  it('answers 429 when a write fails, so Brevo tries again', async () => {
    events.apply.mockRejectedValueOnce(new Error('Datenbank weg'));

    await controller.receive('sender-1', 'hook-key', BODY, res as never);

    expect(res.status).toHaveBeenCalledWith(429);
  });
});
