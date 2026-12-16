import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { DistributedClaims } from '@wepublish/dragonfly/api';
import { givenCampaign, givenDelivery, givenUser } from '../send/send.fixtures';
import { NewsletterRetentionService } from './newsletter-retention.service';
import { NewsletterStatsService } from './newsletter-stats.service';

const DAY = 24 * 60 * 60_000;
const NOW = new Date('2026-12-15T03:00:00Z');
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

describe('NewsletterRetentionService (database)', () => {
  let db: TestDatabase;
  let service: NewsletterRetentionService;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    service = new NewsletterRetentionService(
      db.prisma,
      new NewsletterStatsService(db.prisma)
    );
  });

  const deliveryOf = async (startedDaysAgo: number, data = {}) => {
    const campaign = await givenCampaign(db.prisma, {
      sendStatus: 'sent',
      startedAt: ago(startedDaysAgo),
    });
    const user = await givenUser(db.prisma);

    return givenDelivery(db.prisma, campaign.id, user.id, {
      email: user.email.toLowerCase(),
      state: 'sent',
      sentAt: ago(startedDaysAgo),
      ...data,
    });
  };

  const clicked = (
    userId: string,
    email: string,
    daysAgo: number,
    providerEventId: string,
    source: 'newsletter' | 'poll' = 'newsletter'
  ) =>
    db.prisma.emailQualityEvent.create({
      data: {
        userId,
        email,
        type: 'clicked',
        source,
        occurredAt: ago(daysAgo),
        providerEventId,
      },
    });

  it('clears the address and the agent of hits older than 30 days', async () => {
    const delivery = await deliveryOf(40);
    const old = await db.prisma.newsletterEvent.create({
      data: {
        deliveryId: delivery.id,
        type: 'open',
        occurredAt: ago(31),
        ipPrefix: '85.1.2.0/24',
        userAgent: 'Thunderbird',
      },
    });
    const recent = await db.prisma.newsletterEvent.create({
      data: {
        deliveryId: delivery.id,
        type: 'open',
        occurredAt: ago(29),
        ipPrefix: '85.1.2.0/24',
        userAgent: 'Thunderbird',
      },
    });

    await service.run(NOW);

    expect(
      await db.prisma.newsletterEvent.findUniqueOrThrow({
        where: { id: old.id },
      })
    ).toMatchObject({ ipPrefix: null, userAgent: null, type: 'open' });
    expect(
      await db.prisma.newsletterEvent.findUniqueOrThrow({
        where: { id: recent.id },
      })
    ).toMatchObject({ ipPrefix: '85.1.2.0/24', userAgent: 'Thunderbird' });
  });

  it('rolls up every campaign whose send started more than 90 days ago, a paused one too', async () => {
    const due = await givenCampaign(db.prisma, {
      sendStatus: 'paused',
      startedAt: ago(91),
    });
    const young = await givenCampaign(db.prisma, {
      sendStatus: 'sent',
      startedAt: ago(89),
    });
    const unsent = await givenCampaign(db.prisma);

    const result = await service.run(NOW);

    const rolledUp = await db.prisma.newsletterCampaign.findMany({
      where: {
        id: { in: [due.id, young.id, unsent.id] },
        rolledUpAt: { not: null },
      },
      select: { id: true },
    });
    expect(rolledUp).toEqual([{ id: due.id }]);
    expect(result.rolledUp).toBeGreaterThanOrEqual(1);
  });

  it('clears engagement 12 months after the start, and keeps one clicked proof per address, no longer naming the issue', async () => {
    const engaged = {
      firstOpenAt: ago(399),
      firstHumanOpenAt: ago(399),
      firstClickAt: ago(399),
      openCount: 2,
      clickCount: 1,
    };
    const first = await deliveryOf(400, engaged);
    const user = await db.prisma.user.findUniqueOrThrow({
      where: { id: first.userId },
    });
    const older = await deliveryOf(420, engaged);
    await db.prisma.newsletterDelivery.update({
      where: { id: older.id },
      data: { userId: user.id, email: first.email },
    });
    const kept = await deliveryOf(30, engaged);
    await clicked(user.id, first.email, 419, `newsletter:${older.id}:clicked`);
    await clicked(user.id, first.email, 399, `newsletter:${first.id}:clicked`);
    await db.prisma.emailQualityEvent.create({
      data: {
        userId: user.id,
        email: first.email,
        type: 'hardBounce',
        source: 'webhook',
        occurredAt: ago(398),
        providerEventId: `newsletter:${first.id}:hardBounce`,
      },
    });
    // a newer proof from Mailchimp: the old newsletter one can go entirely
    const other = await deliveryOf(400, engaged);
    await clicked(
      other.userId,
      other.email,
      399,
      `newsletter:${other.id}:clicked`
    );
    await clicked(
      other.userId,
      other.email,
      10,
      'mailchimp:42:clicked',
      'poll'
    );

    await service.run(NOW);

    expect(
      await db.prisma.newsletterDelivery.findUniqueOrThrow({
        where: { id: first.id },
      })
    ).toMatchObject({
      firstOpenAt: null,
      firstHumanOpenAt: null,
      firstClickAt: null,
      openCount: 0,
      clickCount: 0,
      // the delivery record itself stays
      state: 'sent',
      email: first.email,
    });
    expect(
      await db.prisma.newsletterDelivery.findUniqueOrThrow({
        where: { id: kept.id },
      })
    ).toMatchObject({ clickCount: 1, openCount: 2 });

    const evidence = await db.prisma.emailQualityEvent.findMany({
      where: { userId: { in: [user.id, other.userId] } },
      orderBy: { occurredAt: 'asc' },
      select: {
        userId: true,
        type: true,
        occurredAt: true,
        providerEventId: true,
      },
    });
    expect(evidence).toEqual(
      [
        {
          userId: user.id,
          type: 'clicked',
          occurredAt: ago(399),
          providerEventId: null,
        },
        {
          userId: other.userId,
          type: 'clicked',
          occurredAt: ago(10),
          providerEventId: 'mailchimp:42:clicked',
        },
        {
          userId: user.id,
          type: 'hardBounce',
          occurredAt: ago(398),
          providerEventId: `newsletter:${first.id}:hardBounce`,
        },
      ].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
    );
  });

  it('runs on one replica only when another holds the night', async () => {
    const claims = { claim: vi.fn(async () => 'taken') };
    service = new NewsletterRetentionService(
      db.prisma,
      new NewsletterStatsService(db.prisma),
      claims as unknown as DistributedClaims
    );
    const spy = vi.spyOn(service, 'run');

    await expect(service.runNightly()).resolves.toBeNull();
    expect(spy).not.toHaveBeenCalled();
    expect(claims.claim).toHaveBeenCalledWith(
      'newsletter-retention',
      expect.any(Number),
      expect.anything()
    );
  });
});
