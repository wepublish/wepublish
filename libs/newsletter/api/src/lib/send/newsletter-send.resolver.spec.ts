import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { AuthSession, AuthSessionType } from '@wepublish/authentication/api';
import { NewsletterCampaignService } from '../newsletter-campaign.service';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterQueueConfig } from '../queue/newsletter-queue.config';
import { NewsletterSenderService } from '../sender/newsletter-sender.service';
import { NewsletterAudienceService } from './newsletter-audience.service';
import { NewsletterSendResolver } from './newsletter-send.resolver';
import { NewsletterSendService } from './newsletter-send.service';
import { NewsletterTestSendService } from './newsletter-test-send.service';

const sessionWith = (permissions: string[]) =>
  ({
    type: AuthSessionType.User,
    user: { id: 'editor-1' },
    roles: [{ id: 'r', permissionIDs: permissions }],
  }) as unknown as AuthSession;

const setup = ({ queue = true, sender = true } = {}) => {
  const campaigns = {
    get: vi.fn(async (id: string) => ({
      id,
      listId: id === 'no-list' ? null : 'l1',
    })),
  };
  const audience = {
    count: vi.fn(async () => ({ recipients: 3, skipped: 1 })),
    queuedAhead: vi.fn(async () => 5),
  };
  const sends = {
    schedule: vi.fn(async () => undefined),
    pause: vi.fn(async () => undefined),
    resume: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
    sendAlert: vi.fn(async () => 'stalled'),
  };
  const tests = {
    send: vi.fn(async (_id: string, emails: string[]) => emails),
  };
  const prisma = {
    newsletterDelivery: {
      groupBy: vi.fn(async () => [
        { state: 'sent', _count: { _all: 7 } },
        { state: 'skipped', _count: { _all: 2 } },
      ]),
    },
  };
  const resolver = new NewsletterSendResolver(
    prisma as unknown as PrismaClient,
    campaigns as unknown as NewsletterCampaignService,
    sends as unknown as NewsletterSendService,
    {
      get: vi.fn(async () => (sender ? { id: 's1' } : null)),
    } as unknown as NewsletterSenderService,
    { available: queue } as unknown as NewsletterQueues,
    audience as unknown as NewsletterAudienceService,
    tests as unknown as NewsletterTestSendService,
    queue ? ({ ratePerHour: 1000 } as NewsletterQueueConfig) : null
  );

  return { resolver, sends, tests, campaigns, prisma, audience };
};

const INPUT = { subject: 'Hallo', preheader: '' };

describe('NewsletterSendResolver', () => {
  it('estimates a send from its list, the mails ahead of it and the rate', async () => {
    const { resolver, audience } = setup();

    await expect(resolver.newsletterSendEstimate('c1')).resolves.toEqual({
      recipients: 3,
      skipped: 1,
      queuedAhead: 5,
      ratePerHour: 1000,
    });
    expect(audience.count).toHaveBeenCalledWith('l1');
    expect(audience.queuedAhead).toHaveBeenCalledWith('c1');
  });

  it('refuses an estimate without a list or without SMTP', async () => {
    await expect(
      setup().resolver.newsletterSendEstimate('no-list')
    ).rejects.toThrow('Bitte zuerst eine Liste wählen.');
    await expect(
      setup({ queue: false }).resolver.newsletterSendEstimate('c1')
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('schedules in the name of the signed-in editor and answers the campaign', async () => {
    const { resolver, sends } = setup();

    await expect(
      resolver.scheduleNewsletterCampaign('c1', INPUT, sessionWith([]))
    ).resolves.toEqual({ id: 'c1', listId: 'l1' });
    expect(sends.schedule).toHaveBeenCalledWith('c1', INPUT, 'editor-1');
  });

  it.each([{ queue: false }, { sender: false }])(
    'refuses every send while SMTP is not available (%j)',
    async options => {
      const { resolver, sends, tests } = setup(options);

      await expect(
        resolver.scheduleNewsletterCampaign('c1', INPUT, sessionWith([]))
      ).rejects.toThrow(ServiceUnavailableException);
      await expect(resolver.resumeNewsletterCampaign('c1')).rejects.toThrow(
        ServiceUnavailableException
      );
      await expect(
        resolver.sendNewsletterTest(
          'c1',
          ['a@example.ch'],
          null,
          sessionWith([])
        )
      ).rejects.toThrow(ServiceUnavailableException);
      expect(sends.schedule).not.toHaveBeenCalled();
      expect(tests.send).not.toHaveBeenCalled();
    }
  );

  it('sends a test as a reader only for whoever may see that reader', async () => {
    const { resolver, tests } = setup();

    await expect(
      resolver.sendNewsletterTest(
        'c1',
        ['a@example.ch'],
        'user-9',
        sessionWith([])
      )
    ).rejects.toThrow(ForbiddenException);

    await resolver.sendNewsletterTest(
      'c1',
      ['a@example.ch'],
      'user-9',
      sessionWith(['CAN_GET_USER'])
    );
    expect(tests.send).toHaveBeenCalledWith('c1', ['a@example.ch'], 'user-9');
  });

  it('counts the delivery rows by state', async () => {
    const { resolver } = setup();

    await expect(
      resolver.deliveryCounts({ id: 'c1' } as never)
    ).resolves.toEqual({
      pending: 0,
      sending: 0,
      sent: 7,
      failed: 0,
      skipped: 2,
      unknown: 0,
      total: 9,
    });
  });

  it('asks for no counts and no alert before a campaign is scheduled', async () => {
    const { resolver, prisma, sends } = setup();

    await expect(
      resolver.deliveryCounts({ id: 'c1', sendStatus: null } as never)
    ).resolves.toMatchObject({ total: 0 });
    await expect(
      resolver.sendAlert({ id: 'c1', sendStatus: null } as never)
    ).resolves.toBeNull();
    expect(prisma.newsletterDelivery.groupBy).not.toHaveBeenCalled();
    expect(sends.sendAlert).not.toHaveBeenCalled();
  });
});
