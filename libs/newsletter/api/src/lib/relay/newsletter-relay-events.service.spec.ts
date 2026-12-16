import { EmailQualityRecorder } from '@wepublish/mail/api';
import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import {
  givenCampaign,
  givenDelivery,
  givenList,
  givenSubscriber,
  givenUser,
} from '../send/send.fixtures';
import { RelayEvent } from './brevo-relay';
import { NewsletterRelayEventsService } from './newsletter-relay-events.service';

describe('NewsletterRelayEventsService (database)', () => {
  let db: TestDatabase;
  let recorder: { recordUserSignals: ReturnType<typeof vi.fn> };
  let service: NewsletterRelayEventsService;
  let seq = 0;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    recorder = { recordUserSignals: vi.fn(async () => undefined) };
    service = new NewsletterRelayEventsService(
      db.prisma,
      recorder as unknown as EmailQualityRecorder
    );
  });

  const given = async (
    state: 'sent' | 'unknown' = 'sent',
    campaign: object = {}
  ) => {
    const list = await givenList(db.prisma);
    const user = await givenUser(db.prisma);
    const subscriber = await givenSubscriber(db.prisma, list.id, user.id);
    const { id: campaignId } = await givenCampaign(db.prisma, {
      listId: list.id,
      sendStatus: 'sent',
      ...campaign,
    });
    const delivery = await givenDelivery(db.prisma, campaignId, user.id, {
      subscriberId: subscriber.id,
      email: user.email,
      state,
      providerMessageId: `relay-${++seq}@brevo`,
    });

    return { delivery, subscriber, user };
  };

  const event = (
    deliveryId: string | null,
    change: Partial<RelayEvent> = {}
  ): RelayEvent => ({
    deliveryId,
    messageId: null,
    type: 'delivered',
    evidence: null,
    detail: null,
    occurredAt: new Date('2026-12-15T08:00:00Z'),
    providerEventId: `brevo:${++seq}`,
    ...change,
  });

  const rowOf = (id: string) =>
    db.prisma.newsletterDelivery.findUniqueOrThrow({ where: { id } });

  it('sets the outcome field once: the first event of a type wins', async () => {
    const { delivery } = await given();

    await service.apply(
      event(delivery.id, {
        type: 'hardBounce',
        evidence: 'hardBounce',
        detail: 'erst',
      })
    );
    await service.apply(
      event(delivery.id, {
        type: 'hardBounce',
        evidence: 'hardBounce',
        detail: 'später',
        occurredAt: new Date('2026-12-16T00:00:00Z'),
      })
    );

    expect(await rowOf(delivery.id)).toMatchObject({
      bouncedAt: new Date('2026-12-15T08:00:00Z'),
      bounceDetail: 'erst',
    });
    expect(
      await db.prisma.newsletterEvent.count({
        where: { deliveryId: delivery.id },
      })
    ).toBe(2);
  });

  it('stores a retried event once', async () => {
    const { delivery } = await given();
    const retried = event(delivery.id, { type: 'softBounce', detail: 'voll' });

    await service.apply(retried);
    await service.apply(retried);

    expect(
      await db.prisma.newsletterEvent.count({
        where: { deliveryId: delivery.id },
      })
    ).toBe(1);
    expect(await rowOf(delivery.id)).toMatchObject({
      softBounceDetail: 'voll',
    });
  });

  it('moves an unknown delivery to sent: the relay had the mail', async () => {
    const { delivery } = await given('unknown');

    await service.apply(event(delivery.id));

    expect(await rowOf(delivery.id)).toMatchObject({ state: 'sent' });
    expect((await rowOf(delivery.id)).deliveredAt).toBeInstanceOf(Date);
  });

  it('finds the delivery by the relay message id when the header did not come back', async () => {
    const { delivery } = await given();

    await expect(
      service.apply(event(null, { messageId: delivery.providerMessageId }))
    ).resolves.toBe(true);
    expect((await rowOf(delivery.id)).deliveredAt).toBeInstanceOf(Date);
  });

  it('writes nothing for a delivery it does not know', async () => {
    await expect(
      service.apply(event('01900000-0000-7000-8000-000000000000'))
    ).resolves.toBe(false);
  });

  it.each([
    ['complaint', 'spamComplaint', 'complainedAt'],
    ['unsubscribe', 'optedOut', 'unsubscribedAt'],
  ] as const)(
    'takes the reader off the list on a %s, and records the evidence once',
    async (type, evidence, field) => {
      const { delivery, subscriber, user } = await given();

      await service.apply(event(delivery.id, { type, evidence }));

      expect((await rowOf(delivery.id))[field]).toBeInstanceOf(Date);
      expect(
        (
          await db.prisma.newsletterSubscriber.findUniqueOrThrow({
            where: { id: subscriber.id },
          })
        ).unsubscribedAt
      ).toBeInstanceOf(Date);
      expect(recorder.recordUserSignals).toHaveBeenCalledWith({
        userId: user.id,
        email: user.email,
        signals: [
          expect.objectContaining({
            type: evidence,
            providerEventId: `newsletter:${delivery.id}:${evidence}`,
          }),
        ],
        source: 'webhook',
      });
    }
  );

  it('records a hard bounce as evidence, a soft bounce or a block as none', async () => {
    const { delivery } = await given();

    await service.apply(event(delivery.id, { type: 'softBounce' }));
    await service.apply(
      event(delivery.id, { type: 'blocked', detail: 'blockiert' })
    );
    expect(recorder.recordUserSignals).not.toHaveBeenCalled();
    expect(await rowOf(delivery.id)).toMatchObject({
      state: 'sent',
      blockDetail: 'blockiert',
    });

    await service.apply(
      event(delivery.id, { type: 'hardBounce', evidence: 'invalid' })
    );
    expect(recorder.recordUserSignals).toHaveBeenCalledWith(
      expect.objectContaining({
        signals: [expect.objectContaining({ type: 'invalid' })],
      })
    );
  });

  it('keeps no raw event after the roll-up, and still sets the outcome', async () => {
    const { delivery } = await given('sent', { rolledUpAt: new Date() });

    await service.apply(
      event(delivery.id, { type: 'complaint', evidence: 'spamComplaint' })
    );

    expect(
      await db.prisma.newsletterEvent.count({
        where: { deliveryId: delivery.id },
      })
    ).toBe(0);
    expect((await rowOf(delivery.id)).complainedAt).toBeInstanceOf(Date);
  });
});
