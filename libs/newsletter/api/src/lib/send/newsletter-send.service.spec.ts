import { NewsletterDeliveryState } from '@prisma/client';
import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterSendService } from './newsletter-send.service';
import {
  FakeNewsletterQueues,
  givenCampaign,
  givenDelivery,
  givenList,
  givenUser,
  statusOf,
} from './send.fixtures';

const MINUTE = 60_000;

describe('NewsletterSendService (database)', () => {
  let db: TestDatabase;
  let queues: FakeNewsletterQueues;
  let service: NewsletterSendService;

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    queues = new FakeNewsletterQueues();
    service = new NewsletterSendService(
      db.prisma,
      queues as unknown as NewsletterQueues
    );
  });

  const input = {
    subject: 'Neu: *|FNAME|*',
    preheader: 'Was heute wichtig ist',
  };

  const campaignOnList = async (
    data: Parameters<typeof givenCampaign>[1] = {},
    list: Parameters<typeof givenList>[1] = {}
  ) => {
    const { id: listId } = await givenList(db.prisma, list);

    return givenCampaign(db.prisma, { listId, ...data });
  };

  describe('schedule', () => {
    it('schedules a new campaign and adds its prepare job, delayed to the time', async () => {
      const campaign = await campaignOnList();
      const user = await givenUser(db.prisma);
      const at = new Date(Date.now() + 60 * MINUTE);

      const scheduled = await service.schedule(
        campaign.id,
        { ...input, scheduledAt: at, utmCampaign: 'ausgabe-1' },
        user.id
      );

      expect(scheduled).toMatchObject({
        sendStatus: 'scheduled',
        sendGeneration: 1,
        subject: 'Neu: *|FNAME|*',
        scheduledAt: at,
        scheduledById: user.id,
        utmCampaign: 'ausgabe-1',
        // the medium's defaults (D10)
        trackOpens: true,
        trackClicks: true,
      });
      expect((scheduled.document as { preheader: string }).preheader).toBe(
        'Was heute wichtig ist'
      );
      expect(queues.prepared).toHaveLength(1);
      expect(queues.prepared[0]).toMatchObject({
        campaignId: campaign.id,
        generation: 1,
      });
      expect(queues.prepared[0].delay).toBeGreaterThan(59 * MINUTE);
    });

    it('reads the tracking defaults from the settings, and takes the choice of the dialog', async () => {
      await db.prisma.setting.upsert({
        where: { name: 'newsletterTrackOpens' },
        update: { value: false },
        create: { name: 'newsletterTrackOpens', value: false },
      });

      try {
        const first = await campaignOnList();
        const second = await campaignOnList();

        await expect(
          service.schedule(first.id, input, null)
        ).resolves.toMatchObject({ trackOpens: false, trackClicks: true });
        await expect(
          service.schedule(
            second.id,
            { ...input, trackOpens: true, trackClicks: false },
            null
          )
        ).resolves.toMatchObject({ trackOpens: true, trackClicks: false });
      } finally {
        await db.prisma.setting.delete({
          where: { name: 'newsletterTrackOpens' },
        });
      }
    });

    it('schedules again after a cancel before the start, under a new generation, without old rows', async () => {
      const campaign = await campaignOnList();
      await service.schedule(campaign.id, input, null);
      const user = await givenUser(db.prisma);
      await givenDelivery(db.prisma, campaign.id, user.id);
      await db.prisma.newsletterLink.create({
        data: { campaignId: campaign.id, position: 1, url: 'https://a.ch' },
      });
      await db.prisma.newsletterCampaign.update({
        where: { id: campaign.id },
        data: {
          sendStatus: 'failed',
          sendError: 'kaputt',
          compiledAt: new Date(),
          html: 'x',
        },
      });

      const again = await service.schedule(campaign.id, input, null);

      expect(again).toMatchObject({
        sendStatus: 'scheduled',
        sendGeneration: 2,
        sendError: null,
        html: null,
        compiledAt: null,
      });
      expect(
        await db.prisma.newsletterDelivery.count({
          where: { campaignId: campaign.id },
        })
      ).toBe(0);
      expect(
        await db.prisma.newsletterLink.count({
          where: { campaignId: campaign.id },
        })
      ).toBe(0);
    });

    it.each([
      [
        { channel: 'mailchimp' as const },
        'Diese Kampagne wird über Mailchimp versandt',
      ],
      [
        { status: 'archived' as const },
        'Eine archivierte Kampagne wird nicht versandt',
      ],
      [
        { sendStatus: 'scheduled' as const },
        'Die Kampagne ist schon geplant oder wird versandt',
      ],
      [
        { sendStatus: 'canceled' as const, startedAt: new Date() },
        'Diese Kampagne wurde schon versandt',
      ],
    ])('refuses %o', async (data, message) => {
      const campaign = await campaignOnList(data);

      await expect(service.schedule(campaign.id, input, null)).rejects.toThrow(
        message
      );
      expect(queues.prepared).toEqual([]);
    });

    it('refuses a campaign without a list, and an empty subject', async () => {
      const withoutList = await givenCampaign(db.prisma);
      const campaign = await campaignOnList();

      await expect(
        service.schedule(withoutList.id, input, null)
      ).rejects.toThrow('Die Kampagne hat keine Liste');
      await expect(
        service.schedule(campaign.id, { ...input, subject: '  ' }, null)
      ).rejects.toThrow('Der Betreff fehlt');
    });

    it.each(['mailchimp', 'rollingBack'] as const)(
      'refuses a list that is %s',
      async rampState => {
        const campaign = await campaignOnList({}, { rampState });

        await expect(
          service.schedule(campaign.id, input, null)
        ).rejects.toThrow('Die Liste wird über Mailchimp versandt');
      }
    );

    it('refuses a ramping list whose last import is older than a day', async () => {
      const stale = await campaignOnList(
        {},
        {
          rampState: 'ramping',
          lastImportAt: new Date(Date.now() - 25 * 60 * MINUTE),
        }
      );
      const fresh = await campaignOnList(
        {},
        { rampState: 'ramping', lastImportAt: new Date() }
      );

      await expect(service.schedule(stale.id, input, null)).rejects.toThrow(
        'Der letzte Import aus Mailchimp ist älter als 24 Stunden'
      );
      await expect(
        service.schedule(fresh.id, input, null)
      ).resolves.toMatchObject({ sendStatus: 'scheduled' });
    });

    it('refuses an unknown campaign', async () => {
      await expect(
        service.schedule('0190f5a2-b3c4-4d5e-8f6a-ffffffffffff', input, null)
      ).rejects.toThrow('Kampagne nicht gefunden');
    });
  });

  describe('cancel', () => {
    it('before the start: cancels, removes the waiting prepare job, and deletes rows and snapshot', async () => {
      const campaign = await campaignOnList();
      await service.schedule(campaign.id, input, null);
      queues.jobStates.set(`prepare-${campaign.id}-1`, 'delayed');
      const user = await givenUser(db.prisma);
      await givenDelivery(db.prisma, campaign.id, user.id);
      await db.prisma.newsletterCampaign.update({
        where: { id: campaign.id },
        data: { sendStatus: 'preparing', compiledAt: new Date(), html: 'x' },
      });

      const canceled = await service.cancel(campaign.id);

      expect(canceled).toMatchObject({
        sendStatus: 'canceled',
        compiledAt: null,
        html: null,
        finishedAt: null,
      });
      expect(queues.removed).toEqual([
        { campaignId: campaign.id, generation: 1 },
      ]);
      expect(
        await db.prisma.newsletterDelivery.count({
          where: { campaignId: campaign.id },
        })
      ).toBe(0);

      // and it can be scheduled again
      await expect(
        service.schedule(campaign.id, input, null)
      ).resolves.toMatchObject({ sendStatus: 'scheduled', sendGeneration: 2 });
    });

    it('after the start: the waiting rows become skipped, and the campaign finishes once nothing is in flight', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'sending',
        startedAt: new Date(),
      });
      const [a, b, c] = await Promise.all([
        givenUser(db.prisma),
        givenUser(db.prisma),
        givenUser(db.prisma),
      ]);
      const pending = await givenDelivery(db.prisma, campaign.id, a.id);
      const inFlight = await givenDelivery(db.prisma, campaign.id, b.id, {
        state: 'sending',
      });
      await givenDelivery(db.prisma, campaign.id, c.id, { state: 'sent' });
      queues.jobStates.set(inFlight.id, 'active');

      const canceled = await service.cancel(campaign.id);

      expect(canceled).toMatchObject({
        sendStatus: 'canceled',
        finishedAt: null,
      });
      expect(
        await db.prisma.newsletterDelivery.findUniqueOrThrow({
          where: { id: pending.id },
        })
      ).toMatchObject({ state: 'skipped', skipReason: 'canceled' });

      // the mail in flight settles its own row, then the check finishes it
      await db.prisma.newsletterDelivery.update({
        where: { id: inFlight.id },
        data: { state: 'sent' },
      });
      await service.completionCheck(campaign.id);

      const finished = await db.prisma.newsletterCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
      });
      expect(finished.sendStatus).toBe('canceled');
      expect(finished.finishedAt).toBeInstanceOf(Date);

      // final: never scheduled again
      await expect(service.schedule(campaign.id, input, null)).rejects.toThrow(
        'Diese Kampagne wurde schon versandt'
      );
    });

    it('refuses a campaign that was never scheduled or is done', async () => {
      const draft = await campaignOnList();
      const sent = await campaignOnList({
        sendStatus: 'sent',
        startedAt: new Date(),
      });

      await expect(service.cancel(draft.id)).rejects.toThrow(
        'Diese Kampagne kann nicht abgebrochen werden'
      );
      await expect(service.cancel(sent.id)).rejects.toThrow(
        'Diese Kampagne kann nicht abgebrochen werden'
      );
    });
  });

  describe('pause and resume', () => {
    it('pauses a sending campaign only', async () => {
      const sending = await campaignOnList({
        sendStatus: 'sending',
        startedAt: new Date(),
      });
      const scheduled = await campaignOnList({ sendStatus: 'scheduled' });

      await expect(service.pause(sending.id)).resolves.toMatchObject({
        sendStatus: 'paused',
      });
      await expect(service.pause(scheduled.id)).rejects.toThrow(
        'Nur ein laufender Versand kann pausiert werden'
      );
    });

    it('resumes a paused campaign: clears the error, adds a job for every waiting row', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'paused',
        startedAt: new Date(),
        sendError: 'SMTP-Anmeldung abgelehnt: 535',
      });
      const [a, b] = await Promise.all([
        givenUser(db.prisma),
        givenUser(db.prisma),
      ]);
      const pending = await givenDelivery(db.prisma, campaign.id, a.id);
      await givenDelivery(db.prisma, campaign.id, b.id, { state: 'sent' });

      await expect(service.resume(campaign.id)).resolves.toMatchObject({
        sendStatus: 'sending',
        sendError: null,
      });
      expect(queues.mails).toEqual([pending.id]);
    });

    it('completes on resume when the last mail finished while paused', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'paused',
        startedAt: new Date(),
      });
      const user = await givenUser(db.prisma);
      await givenDelivery(db.prisma, campaign.id, user.id, { state: 'sent' });

      const resumed = await service.resume(campaign.id);

      expect(resumed.sendStatus).toBe('sent');
      expect(resumed.finishedAt).toBeInstanceOf(Date);
    });

    it('adds the prepare job again for an overdue campaign whose job failed', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'scheduled',
        sendGeneration: 3,
        scheduledAt: new Date(Date.now() - 30 * MINUTE),
      });
      queues.jobStates.set(`prepare-${campaign.id}-3`, 'failed');

      await service.resume(campaign.id);

      expect(queues.removed).toEqual([
        { campaignId: campaign.id, generation: 3 },
      ]);
      expect(queues.prepared).toEqual([
        { campaignId: campaign.id, generation: 3, delay: 0 },
      ]);
    });

    it('refuses a campaign that is not running', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'sent',
        startedAt: new Date(),
      });

      await expect(service.resume(campaign.id)).rejects.toThrow(
        'Dieser Versand kann nicht fortgesetzt werden'
      );
    });
  });

  describe('completionCheck', () => {
    it('marks a sending campaign sent once no row waits or is in flight', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'sending',
        startedAt: new Date(),
      });
      const user = await givenUser(db.prisma);
      const row = await givenDelivery(db.prisma, campaign.id, user.id, {
        state: 'sending',
      });

      await service.completionCheck(campaign.id);
      expect(await statusOf(db.prisma, campaign.id)).toBe('sending');

      await db.prisma.newsletterDelivery.update({
        where: { id: row.id },
        data: { state: NewsletterDeliveryState.unknown },
      });
      await service.completionCheck(campaign.id);

      expect(await statusOf(db.prisma, campaign.id)).toBe('sent');
    });
  });

  describe('recover', () => {
    it('settles rows that a dead worker left in flight as unknown, keeping rows a live job holds', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'sending',
        startedAt: new Date(),
      });
      const [a, b, c] = await Promise.all([
        givenUser(db.prisma),
        givenUser(db.prisma),
        givenUser(db.prisma),
      ]);
      const orphan = await givenDelivery(db.prisma, campaign.id, a.id, {
        state: 'sending',
      });
      const held = await givenDelivery(db.prisma, campaign.id, b.id, {
        state: 'sending',
      });
      const recent = await givenDelivery(db.prisma, campaign.id, c.id, {
        state: 'sending',
      });
      const claimedAt = new Date(Date.now() - 10 * MINUTE);
      await db.query(
        `UPDATE newsletter_deliveries SET "modifiedAt" = $1 WHERE id = ANY($2)`,
        [claimedAt, [orphan.id, held.id]]
      );
      queues.jobStates.set(held.id, 'active');

      await service.recover(campaign.id);

      const rows = await db.prisma.newsletterDelivery.findMany({
        where: { campaignId: campaign.id },
      });
      const byId = new Map(rows.map(row => [row.id, row]));

      expect(byId.get(orphan.id)).toMatchObject({
        state: 'unknown',
        sentAt: claimedAt,
      });
      expect(byId.get(held.id)?.state).toBe('sending');
      expect(byId.get(recent.id)?.state).toBe('sending');
    });
  });

  describe('sendAlert', () => {
    const age = (id: string, minutes: number) =>
      db.query(
        `UPDATE newsletter_campaigns SET "modifiedAt" = now() - make_interval(mins => $2) WHERE id = $1`,
        [id, minutes]
      );

    const alertOf = async (id: string) =>
      service.sendAlert(
        await db.prisma.newsletterCampaign.findUniqueOrThrow({ where: { id } })
      );

    it('reads overdue when the prepare job of a past schedule is missing or failed', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'scheduled',
        sendGeneration: 1,
        scheduledAt: new Date(Date.now() - 11 * MINUTE),
      });

      await expect(alertOf(campaign.id)).resolves.toBe('overdue');

      queues.jobStates.set(`prepare-${campaign.id}-1`, 'waiting');
      await expect(alertOf(campaign.id)).resolves.toBeNull();
    });

    it('is quiet while the schedule is recent', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'scheduled',
        sendGeneration: 1,
        scheduledAt: new Date(Date.now() - 5 * MINUTE),
      });

      await expect(alertOf(campaign.id)).resolves.toBeNull();
    });

    it('reads stalled when nothing moved for 10 minutes and no live job holds the oldest row', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'sending',
        startedAt: new Date(),
      });
      const user = await givenUser(db.prisma);
      const row = await givenDelivery(db.prisma, campaign.id, user.id);
      await db.query(
        `UPDATE newsletter_deliveries SET "modifiedAt" = now() - interval '11 minutes' WHERE id = $1`,
        [row.id]
      );
      await age(campaign.id, 11);

      await expect(alertOf(campaign.id)).resolves.toBe('stalled');

      // a long queue: the job waits behind another campaign's mails
      queues.jobStates.set(row.id, 'waiting');
      await expect(alertOf(campaign.id)).resolves.toBeNull();
    });

    it('reads stalled for a prepare that died with its worker', async () => {
      const campaign = await campaignOnList({
        sendStatus: 'preparing',
        sendGeneration: 2,
      });
      await age(campaign.id, 11);

      await expect(alertOf(campaign.id)).resolves.toBe('stalled');

      queues.jobStates.set(`prepare-${campaign.id}-2`, 'active');
      await expect(alertOf(campaign.id)).resolves.toBeNull();
    });

    it('is null for a campaign that is not running', async () => {
      const campaign = await campaignOnList({ sendStatus: 'paused' });
      await age(campaign.id, 60);

      await expect(alertOf(campaign.id)).resolves.toBeNull();
    });
  });
});
