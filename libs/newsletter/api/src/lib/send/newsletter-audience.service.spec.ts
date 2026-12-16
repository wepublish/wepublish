import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { NewsletterAudienceService } from './newsletter-audience.service';
import {
  givenCampaign,
  givenDelivery,
  givenList,
  givenSubscriber,
  givenUser,
} from './send.fixtures';

const DAY = 24 * 60 * 60_000;

describe('NewsletterAudienceService (database)', () => {
  let db: TestDatabase;
  let audience: NewsletterAudienceService;

  beforeAll(async () => {
    db = await createTestDatabase();
    await db.prisma.setting.create({
      data: { name: 'placeholderEmailPatterns', value: '@noemail.invalid' },
    });
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    audience = new NewsletterAudienceService(db.prisma);
  });

  const reader = async (
    listId: string,
    user: Parameters<typeof givenUser>[1] = {},
    subscriber: Parameters<typeof givenSubscriber>[3] = {}
  ) => {
    const row = await givenUser(db.prisma, user);
    await givenSubscriber(db.prisma, listId, row.id, subscriber);

    return row;
  };

  it('counts who the prepare job would send to, and who it would skip', async () => {
    const { id: listId } = await givenList(db.prisma);
    await reader(listId);
    await reader(listId);
    await reader(listId, {}, { confirmedAt: null });
    await reader(listId, {}, { unsubscribedAt: new Date() });
    await reader(listId, { active: false });
    await reader(listId, { email: `x${Date.now()}@noemail.invalid` });
    const dead = await reader(listId);
    await db.prisma.userEmailQuality.create({
      data: {
        userId: dead.id,
        email: dead.email,
        level: 'dead',
        reason: 'hardBounce',
        since: new Date(),
        lastEvaluatedAt: new Date(),
      },
    });
    const bouncing = await reader(listId);
    for (const days of [3, 10, 20]) {
      const other = await givenCampaign(db.prisma);
      await givenDelivery(db.prisma, other.id, bouncing.id, {
        email: bouncing.email,
        state: 'sent',
        sentAt: new Date(Date.now() - days * DAY),
        softBouncedAt: new Date(Date.now() - days * DAY),
      });
    }
    const stamp = Date.now();
    await reader(listId, { email: `Dup${stamp}@example.ch` });
    await reader(listId, { email: `dup${stamp}@example.ch` });

    expect(await audience.count(listId)).toEqual({ recipients: 3, skipped: 4 });
  });

  it('leaves out readers without the subscription the list requires', async () => {
    const { id: listId } = await givenList(db.prisma, {
      requiresSubscription: true,
      anyMemberPlan: true,
    });
    await reader(listId);

    expect(await audience.count(listId)).toEqual({ recipients: 0, skipped: 0 });
  });

  it('only counts ramped readers while the list is ramping', async () => {
    const { id: listId } = await givenList(db.prisma, { rampState: 'ramping' });
    await reader(listId, {}, { rampedAt: new Date() });
    await reader(listId);

    expect(await audience.count(listId)).toEqual({ recipients: 1, skipped: 0 });
  });

  it('counts the mails of other campaigns still waiting for the relay', async () => {
    const own = await givenCampaign(db.prisma, { sendStatus: 'scheduled' });
    const running = await givenCampaign(db.prisma, { sendStatus: 'sending' });
    const paused = await givenCampaign(db.prisma, { sendStatus: 'paused' });
    for (const [campaign, state] of [
      [running, 'pending'],
      [running, 'pending'],
      [running, 'sent'],
      [paused, 'pending'],
      [own, 'pending'],
    ] as const) {
      const user = await givenUser(db.prisma);
      await givenDelivery(db.prisma, campaign.id, user.id, {
        email: user.email,
        state,
      });
    }

    expect(await audience.queuedAhead(own.id)).toBe(2);
  });
});
