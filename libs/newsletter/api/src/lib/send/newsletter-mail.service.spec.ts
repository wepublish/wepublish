import { EmailQualityEventType } from '@prisma/client';
import { EmailQualityRecorder } from '@wepublish/mail/api';
import { URLAdapter } from '@wepublish/nest-modules';
import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { UnrecoverableError } from 'bullmq';
import { NewsletterRenderService } from '../newsletter-render.service';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NewsletterMailService } from './newsletter-mail.service';
import { NewsletterAudienceService } from './newsletter-audience.service';
import { NewsletterPrepareService } from './newsletter-prepare.service';
import { NewsletterSendService } from './newsletter-send.service';
import { NewsletterSnapshotService } from './newsletter-snapshot.service';
import { NewsletterTransport } from './newsletter-transport.service';
import {
  FakeNewsletterQueues,
  givenCampaign,
  givenList,
  givenSender,
  givenSubscriber,
  givenUser,
  ISSUE_HTML,
} from './send.fixtures';
import { SmtpFailureClass, SmtpSendError } from './smtp-transport';

const tokens = new NewsletterTokens(
  new Map([[1, Buffer.from('k'.repeat(32))]])
);

class FakeTransport {
  sent: { envelope: { from: string; to: string }; raw: string }[] = [];
  failures: {
    kind: SmtpFailureClass;
    response?: string;
    responseCode?: number;
  }[] = [];

  async send(envelope: { from: string; to: string }, raw: Buffer) {
    const failure = this.failures.shift();

    if (failure) {
      throw new SmtpSendError(
        failure.kind,
        Object.assign(new Error('Refused'), {
          response: failure.response,
          responseCode: failure.responseCode,
        })
      );
    }

    this.sent.push({ envelope, raw: raw.toString('utf8') });

    return { response: '250 2.0.0 OK: queued as <relay-1@brevo>' };
  }
}

describe('NewsletterMailService (database)', () => {
  let db: TestDatabase;
  let queues: FakeNewsletterQueues;
  let transport: FakeTransport;
  let recorder: { recordUserSignals: ReturnType<typeof vi.fn> };
  let service: NewsletterMailService;
  let prepare: NewsletterPrepareService;

  beforeAll(async () => {
    db = await createTestDatabase();
    await givenSender(db.prisma);
    await db.prisma.newsletterMergeField.create({
      data: {
        tag: 'FNAME',
        label: 'Vorname',
        expression: 'user.firstName',
        fallback: 'Leserin',
        position: 0,
      },
    });
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    queues = new FakeNewsletterQueues();
    transport = new FakeTransport();
    recorder = { recordUserSignals: vi.fn(async () => undefined) };
    const renderer = {
      render: vi.fn(async (document: unknown) => ({
        html: ISSUE_HTML,
        document,
        missing: [],
      })),
    };
    const snapshots = new NewsletterSnapshotService(
      db.prisma,
      renderer as unknown as NewsletterRenderService,
      new URLAdapter('https://example.ch'),
      'http://localhost:4000',
      tokens
    );
    const sends = new NewsletterSendService(
      db.prisma,
      queues as unknown as NewsletterQueues
    );
    prepare = new NewsletterPrepareService(
      db.prisma,
      snapshots,
      sends,
      queues as unknown as NewsletterQueues,
      new NewsletterAudienceService(db.prisma)
    );
    service = new NewsletterMailService(
      db.prisma,
      sends,
      transport as unknown as NewsletterTransport,
      tokens,
      'bund',
      recorder as unknown as EmailQualityRecorder
    );
  });

  /** A prepared campaign with one row per reader. */
  const preparedFor = async (readers = 1) => {
    const list = await givenList(db.prisma);
    const users = [];

    for (let i = 0; i < readers; i++) {
      const user = await givenUser(db.prisma);
      await givenSubscriber(db.prisma, list.id, user.id);
      users.push(user);
    }

    const campaign = await givenCampaign(db.prisma, {
      listId: list.id,
      sendStatus: 'scheduled',
      sendGeneration: 1,
      subject: 'Hallo *|FNAME|*',
      trackOpens: true,
      trackClicks: true,
    });
    await prepare.prepare(campaign.id, 1);
    const rows = await db.prisma.newsletterDelivery.findMany({
      where: { campaignId: campaign.id },
      orderBy: { userId: 'asc' },
    });

    return { list, campaign, users, rows };
  };

  const rowOf = (id: string) =>
    db.prisma.newsletterDelivery.findUniqueOrThrow({ where: { id } });
  const campaignOf = (id: string) =>
    db.prisma.newsletterCampaign.findUniqueOrThrow({ where: { id } });

  it('sends the personal mail, settles the row and completes the campaign', async () => {
    const { campaign, rows, users } = await preparedFor(1);

    await expect(
      service.deliver(rows[0].id, { lastAttempt: false })
    ).resolves.toBe('done');

    expect(transport.sent).toHaveLength(1);
    expect(transport.sent[0].envelope).toEqual({
      from: 'news@example.ch',
      to: users[0].email,
    });
    expect(transport.sent[0].raw).toContain('Subject: Hallo Jana');
    // header names are case-insensitive; MailComposer writes X-Mailin-Custom
    expect(transport.sent[0].raw).toMatch(
      new RegExp(`^x-mailin-custom: ${rows[0].id}`, 'im')
    );
    expect(await rowOf(rows[0].id)).toMatchObject({
      state: 'sent',
      attempts: 1,
      providerMessageId: 'relay-1@brevo',
    });
    expect((await rowOf(rows[0].id)).sentAt).toBeInstanceOf(Date);
    expect((await campaignOf(campaign.id)).sendStatus).toBe('sent');
  });

  it('sends nothing for a settled row, and settles a row a dead worker left in flight as unknown', async () => {
    const { rows } = await preparedFor(2);
    await service.deliver(rows[0].id, { lastAttempt: false });
    await db.prisma.newsletterDelivery.update({
      where: { id: rows[1].id },
      data: { state: 'sending' },
    });
    const claimed = await rowOf(rows[1].id);

    await service.deliver(rows[0].id, { lastAttempt: false });
    await service.deliver(rows[1].id, { lastAttempt: false });

    expect(transport.sent).toHaveLength(1);
    expect(await rowOf(rows[1].id)).toMatchObject({
      state: 'unknown',
      sentAt: claimed.modifiedAt,
    });
  });

  it('leaves the row waiting while the campaign is paused', async () => {
    const { campaign, rows } = await preparedFor(1);
    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data: { sendStatus: 'paused' },
    });

    await service.deliver(rows[0].id, { lastAttempt: false });

    expect(transport.sent).toEqual([]);
    expect((await rowOf(rows[0].id)).state).toBe('pending');
  });

  it('skips the row of a cancelled campaign', async () => {
    const { campaign, rows } = await preparedFor(1);
    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data: { sendStatus: 'canceled' },
    });

    await service.deliver(rows[0].id, { lastAttempt: false });

    expect(transport.sent).toEqual([]);
    expect(await rowOf(rows[0].id)).toMatchObject({
      state: 'skipped',
      skipReason: 'canceled',
    });
    expect((await campaignOf(campaign.id)).finishedAt).toBeInstanceOf(Date);
  });

  describe('what changed since the prepare', () => {
    it('skips a reader who unsubscribed or was deactivated meanwhile', async () => {
      const { rows, users, list } = await preparedFor(2);
      await db.prisma.newsletterSubscriber.update({
        where: { userId_listId: { userId: users[0].id, listId: list.id } },
        data: { unsubscribedAt: new Date() },
      });
      await db.prisma.user.update({
        where: { id: users[1].id },
        data: { active: false },
      });

      await service.deliver(rows[0].id, { lastAttempt: false });
      await service.deliver(rows[1].id, { lastAttempt: false });

      expect(transport.sent).toEqual([]);
      expect(await rowOf(rows[0].id)).toMatchObject({
        state: 'skipped',
        skipReason: 'unsubscribedMeanwhile',
      });
      expect(await rowOf(rows[1].id)).toMatchObject({
        state: 'skipped',
        skipReason: 'userInactive',
      });
    });

    it('skips an address that turned dead', async () => {
      const { rows, users } = await preparedFor(1);
      await db.prisma.userEmailQuality.create({
        data: {
          userId: users[0].id,
          email: users[0].email,
          level: 'dead',
          reason: 'hardBounce',
          since: new Date(),
          lastEvaluatedAt: new Date(),
        },
      });

      await service.deliver(rows[0].id, { lastAttempt: false });

      expect(await rowOf(rows[0].id)).toMatchObject({
        state: 'skipped',
        skipReason: 'deadAddress',
      });
    });

    it('sends to the new address of a reader who changed it', async () => {
      const { rows, users } = await preparedFor(1);
      const changed = `Neu-${Date.now()}@example.ch`;
      await db.prisma.user.update({
        where: { id: users[0].id },
        data: { email: changed },
      });

      await service.deliver(rows[0].id, { lastAttempt: false });

      expect(transport.sent[0].envelope.to).toBe(changed.toLowerCase());
      expect(await rowOf(rows[0].id)).toMatchObject({
        state: 'sent',
        email: changed.toLowerCase(),
      });
    });

    it('skips a new address another reader of the campaign has already', async () => {
      const { rows, users } = await preparedFor(2);
      await db.prisma.user.update({
        where: { id: users[1].id },
        data: { email: users[0].email.toUpperCase() },
      });

      await service.deliver(rows[1].id, { lastAttempt: false });

      expect(transport.sent).toEqual([]);
      expect(await rowOf(rows[1].id)).toMatchObject({
        state: 'skipped',
        skipReason: 'duplicateAddress',
      });
    });
  });

  describe('a refusal', () => {
    it('gives the row back and asks for a slower queue when throttled', async () => {
      const { rows } = await preparedFor(1);
      transport.failures.push({ kind: 'throttled', responseCode: 421 });

      await expect(
        service.deliver(rows[0].id, { lastAttempt: false })
      ).resolves.toBe('throttled');

      expect((await rowOf(rows[0].id)).state).toBe('pending');
    });

    it('pauses the campaign when the relay refuses the sender', async () => {
      const { campaign, rows } = await preparedFor(2);
      transport.failures.push({
        kind: 'senderRefused',
        responseCode: 535,
        response: '535 Authentication failed',
      });

      await expect(
        service.deliver(rows[0].id, { lastAttempt: false })
      ).resolves.toBe('done');

      expect((await rowOf(rows[0].id)).state).toBe('pending');
      expect(await campaignOf(campaign.id)).toMatchObject({
        sendStatus: 'paused',
        sendError:
          'SMTP-Anmeldung abgelehnt: Refused: 535 Authentication failed',
      });
      // no row turns failed while paused
      await service.deliver(rows[1].id, { lastAttempt: false });
      expect((await rowOf(rows[1].id)).state).toBe('pending');
    });

    it('retries a temporary failure, and fails the row on the last attempt', async () => {
      const { campaign, rows } = await preparedFor(1);
      transport.failures.push(
        { kind: 'temporary', responseCode: 450 },
        { kind: 'temporary', responseCode: 450 }
      );

      await expect(
        service.deliver(rows[0].id, { lastAttempt: false })
      ).rejects.toThrow('Refused');
      expect((await rowOf(rows[0].id)).state).toBe('pending');

      await expect(
        service.deliver(rows[0].id, { lastAttempt: true })
      ).resolves.toBe('done');
      expect(await rowOf(rows[0].id)).toMatchObject({
        state: 'failed',
        attempts: 2,
      });
      expect((await campaignOf(campaign.id)).sendStatus).toBe('sent');
    });

    it('records a hard bounce for an address that does not exist', async () => {
      const { rows, users } = await preparedFor(1);
      transport.failures.push({
        kind: 'recipientRefused',
        responseCode: 550,
        response: '550 5.1.1 <x>: Recipient address rejected',
      });

      await expect(
        service.deliver(rows[0].id, { lastAttempt: false })
      ).rejects.toThrow(UnrecoverableError);

      const row = await rowOf(rows[0].id);
      expect(row).toMatchObject({
        state: 'failed',
        bounceDetail: '550 5.1.1 <x>: Recipient address rejected',
      });
      expect(row.bouncedAt).toBeInstanceOf(Date);
      expect(recorder.recordUserSignals).toHaveBeenCalledWith({
        userId: users[0].id,
        email: users[0].email,
        signals: [
          expect.objectContaining({
            type: EmailQualityEventType.hardBounce,
            providerEventId: `newsletter:${rows[0].id}:hardBounce`,
          }),
        ],
        source: 'send',
      });
    });

    it('records no bounce for a policy refusal', async () => {
      const { rows } = await preparedFor(1);
      transport.failures.push({
        kind: 'recipientRefused',
        responseCode: 550,
        response: '550 5.7.1 Message rejected',
      });

      await expect(
        service.deliver(rows[0].id, { lastAttempt: false })
      ).rejects.toThrow(UnrecoverableError);

      expect(await rowOf(rows[0].id)).toMatchObject({
        state: 'failed',
        bouncedAt: null,
      });
      expect(recorder.recordUserSignals).not.toHaveBeenCalled();
    });

    it('marks the row unknown when the outcome is unknown, and never sends it again', async () => {
      const { campaign, rows } = await preparedFor(1);
      transport.failures.push({ kind: 'unknown' });

      await expect(
        service.deliver(rows[0].id, { lastAttempt: false })
      ).resolves.toBe('done');
      await service.deliver(rows[0].id, { lastAttempt: false });

      const row = await rowOf(rows[0].id);
      expect(row.state).toBe('unknown');
      expect(row.sentAt).toBeInstanceOf(Date);
      expect(transport.sent).toEqual([]);
      expect((await campaignOf(campaign.id)).sendStatus).toBe('sent');
    });
  });
});
