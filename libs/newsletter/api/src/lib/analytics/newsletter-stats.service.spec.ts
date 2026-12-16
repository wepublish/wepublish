import { Prisma } from '@prisma/client';
import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { givenCampaign, givenDelivery, givenUser } from '../send/send.fixtures';
import { NewsletterStatsService } from './newsletter-stats.service';

const HOUR = 60 * 60_000;
const STARTED = new Date('2026-09-01T06:00:00Z');
const after = (ms: number) => new Date(STARTED.getTime() + ms);

describe('NewsletterStatsService (database)', () => {
  let db: TestDatabase;
  let stats: NewsletterStatsService;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    stats = new NewsletterStatsService(db.prisma);
  });

  const campaign = () =>
    givenCampaign(db.prisma, { sendStatus: 'sent', startedAt: STARTED });

  let seq = 0;
  const row = async (
    campaignId: string,
    data: Partial<Prisma.NewsletterDeliveryUncheckedCreateInput> = {},
    domain = 'example.ch'
  ) => {
    const user = await givenUser(db.prisma, {
      email: `r${++seq}-${Date.now()}@${domain}`,
    });

    return givenDelivery(db.prisma, campaignId, user.id, {
      email: user.email.toLowerCase(),
      state: 'sent',
      sentAt: STARTED,
      ...data,
    });
  };

  const event = (
    deliveryId: string,
    data: Partial<Prisma.NewsletterEventUncheckedCreateInput>
  ) =>
    db.prisma.newsletterEvent.create({
      data: {
        deliveryId,
        type: 'click',
        verdict: 'likelyHuman',
        occurredAt: after(10 * 60_000),
        ...data,
      },
    });

  const reached = {
    deliveredAt: after(1000),
    firstOpenAt: after(HOUR),
    firstHumanOpenAt: after(HOUR),
    firstClickAt: after(HOUR),
    openCount: 1,
    clickCount: 1,
  };

  it('reads every outcome and engagement figure from the rows, as §6.9 defines them', async () => {
    const { id } = await campaign();
    await row(id, { state: 'skipped', skipReason: 'deadAddress' });
    await row(id, { state: 'skipped', skipReason: 'duplicateAddress' });
    await row(id, { state: 'pending', sentAt: null });
    await row(id, { state: 'failed', sentAt: null });
    await row(id, { state: 'unknown' });
    await row(id, reached);
    await row(id, { firstOpenAt: after(1000) });
    await row(id, { bouncedAt: after(2000), ...reached });
    await row(id, { blockedAt: after(2000) });
    await row(id, { softBouncedAt: after(2000) });
    await row(id, { unsubscribedAt: after(HOUR), complainedAt: after(HOUR) });

    expect(await stats.report(id)).toMatchObject({
      rolledUp: false,
      recipients: 9,
      skipped: 2,
      skippedByReason: [
        { reason: 'deadAddress', count: 1 },
        { reason: 'duplicateAddress', count: 1 },
      ],
      inFlight: 1,
      sent: 6,
      failed: 1,
      unknown: 1,
      hardBounced: 1,
      hardBounceRate: 1 / 9,
      blocked: 1,
      softBounced: 1,
      delivered: 4,
      confirmedByRelay: 2,
      // the bounced row's opens and clicks are not on a delivered row
      uniqueHumanOpens: 1,
      machineOpens: 1,
      uniqueClicks: 1,
      unsubscribed: 1,
      complained: 1,
      openRate: 0.25,
      clickThroughRate: 0.25,
      clickToOpenRate: 1,
      unsubscribeRate: 0.25,
      complaintRate: 0.25,
    });
  });

  it('sums a campaign up for the list: recipients and the two rates, frozen after the roll-up', async () => {
    const { id } = await campaign();
    await row(id, reached);
    await row(id);
    await row(id, { state: 'skipped', skipReason: 'deadAddress' });

    expect(await stats.summary(id)).toEqual({
      recipients: 2,
      delivered: 2,
      openRate: 0.5,
      clickThroughRate: 0.5,
    });

    await stats.rollUp(id);
    await db.prisma.newsletterDelivery.updateMany({
      where: { campaignId: id, firstClickAt: null, state: 'sent' },
      data: { blockedAt: new Date() },
    });

    expect(await stats.summary(id)).toEqual({
      recipients: 2,
      delivered: 1,
      openRate: 0.5,
      clickThroughRate: 0.5,
    });
  });

  it('has no rates while nothing was delivered', async () => {
    const { id } = await campaign();
    await row(id, { state: 'pending', sentAt: null });

    expect(await stats.report(id)).toMatchObject({
      delivered: 0,
      openRate: null,
      clickThroughRate: null,
      clickToOpenRate: null,
      unsubscribeRate: null,
      complaintRate: null,
    });
  });

  it('breaks clicks down per link, opens and clicks per hour, and the outcome per domain', async () => {
    const { id } = await campaign();
    await db.prisma.newsletterLink.createMany({
      data: [
        {
          campaignId: id,
          position: 1,
          url: 'https://example.ch/a',
          label: 'Eins',
        },
        {
          campaignId: id,
          position: 2,
          url: 'https://example.org/b',
          label: null,
        },
      ],
    });
    const anna = await row(id, reached, 'gmail.com');
    const ben = await row(id, reached, 'gmail.com');
    await row(id, { bouncedAt: after(1000) }, 'bluewin.ch');
    await event(anna.id, { linkPosition: 1 });
    await event(anna.id, { linkPosition: 1, occurredAt: after(2 * HOUR + 5) });
    await event(ben.id, { linkPosition: 1 });
    await event(ben.id, { linkPosition: 2, verdict: 'scanner' });
    await event(ben.id, { type: 'open', linkPosition: null });
    await event(ben.id, {
      type: 'open',
      linkPosition: null,
      occurredAt: after(80 * HOUR),
    });

    const report = await stats.report(id);

    expect(report.perLink).toEqual([
      {
        position: 1,
        url: 'https://example.ch/a',
        label: 'Eins',
        clicks: 3,
        uniqueClicks: 2,
      },
      {
        position: 2,
        url: 'https://example.org/b',
        label: null,
        clicks: 0,
        uniqueClicks: 0,
      },
    ]);
    expect(report.hourly).toEqual([
      { hour: 0, opens: 1, clicks: 2 },
      { hour: 2, opens: 0, clicks: 1 },
    ]);
    expect(report.perDomain).toEqual([
      {
        domain: 'gmail.com',
        recipients: 2,
        delivered: 2,
        hardBounced: 0,
        blocked: 0,
        softBounced: 0,
        uniqueHumanOpens: 2,
        uniqueClicks: 2,
      },
      {
        domain: 'bluewin.ch',
        recipients: 1,
        delivered: 0,
        hardBounced: 1,
        blocked: 0,
        softBounced: 0,
        uniqueHumanOpens: 0,
        uniqueClicks: 0,
      },
    ]);
  });

  it('after the roll-up reads engagement from the stats, over the delivered count frozen with them', async () => {
    const { id } = await campaign();
    await db.prisma.newsletterLink.create({
      data: { campaignId: id, position: 1, url: 'https://example.ch/a' },
    });
    const anna = await row(id, reached, 'gmail.com');
    const ben = await row(id, {}, 'gmail.com');
    await event(anna.id, { linkPosition: 1 });
    const before = await stats.report(id);

    await expect(stats.rollUp(id)).resolves.toBe(true);
    await expect(stats.rollUp(id)).resolves.toBe(false);

    expect(
      await db.prisma.newsletterEvent.count({
        where: { delivery: { campaignId: id } },
      })
    ).toBe(0);
    expect(
      (await db.prisma.newsletterCampaign.findUniqueOrThrow({ where: { id } }))
        .rolledUpAt
    ).toBeInstanceOf(Date);
    const frozen = await stats.report(id);
    expect({ ...frozen, rolledUp: false }).toEqual(before);
    expect(frozen.rolledUp).toBe(true);

    // a late bounce and an unsubscribe after the roll-up
    await db.prisma.newsletterDelivery.update({
      where: { id: ben.id },
      data: { bouncedAt: new Date() },
    });
    await db.prisma.newsletterDelivery.update({
      where: { id: anna.id },
      data: { unsubscribedAt: new Date() },
    });

    expect(await stats.report(id)).toMatchObject({
      delivered: 1,
      hardBounced: 1,
      // still over the two delivered at the roll-up
      openRate: 0.5,
      clickThroughRate: 0.5,
      // live: over the delivered count of now
      unsubscribeRate: 1,
      perLink: [expect.objectContaining({ position: 1, clicks: 1 })],
      perDomain: [
        expect.objectContaining({
          domain: 'gmail.com',
          delivered: 1,
          hardBounced: 1,
          uniqueHumanOpens: 1,
        }),
      ],
    });
  });
});
