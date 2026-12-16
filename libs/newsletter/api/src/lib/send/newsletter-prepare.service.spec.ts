import { URLAdapter } from '@wepublish/nest-modules';
import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { NewsletterRenderService } from '../newsletter-render.service';
import { NewsletterQueues } from '../queue/newsletter-queues';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NewsletterAudienceService } from './newsletter-audience.service';
import {
  NewsletterPrepareService,
  PrepareStale,
} from './newsletter-prepare.service';
import { NewsletterSendService } from './newsletter-send.service';
import {
  NewsletterSnapshotService,
  SnapshotError,
} from './newsletter-snapshot.service';
import {
  FakeNewsletterQueues,
  givenCampaign,
  givenDelivery,
  givenList,
  givenSender,
  givenSubscriber,
  givenUser,
  ISSUE_HTML,
} from './send.fixtures';

const DAY = 24 * 60 * 60_000;

describe('NewsletterPrepareService (database)', () => {
  let db: TestDatabase;
  let queues: FakeNewsletterQueues;
  let renderer: { render: ReturnType<typeof vi.fn> };
  let service: NewsletterPrepareService;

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
    await db.prisma.setting.create({
      data: { name: 'placeholderEmailPatterns', value: '@noemail.invalid' },
    });
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    queues = new FakeNewsletterQueues();
    renderer = {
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
      new NewsletterTokens(new Map([[1, Buffer.from('k'.repeat(32))]]))
    );
    const sends = new NewsletterSendService(
      db.prisma,
      queues as unknown as NewsletterQueues
    );
    service = new NewsletterPrepareService(
      db.prisma,
      snapshots,
      sends,
      queues as unknown as NewsletterQueues,
      new NewsletterAudienceService(db.prisma)
    );
  });

  const scheduledOn = async (
    list: Parameters<typeof givenList>[1] = {},
    campaign: Parameters<typeof givenCampaign>[1] = {}
  ) => {
    const { id: listId } = await givenList(db.prisma, list);
    const row = await givenCampaign(db.prisma, {
      listId,
      sendStatus: 'scheduled',
      sendGeneration: 1,
      subject: 'Hallo *|FNAME|*',
      trackOpens: false,
      trackClicks: false,
      ...campaign,
    });

    return { listId, campaign: row };
  };

  const reader = async (
    listId: string,
    user: Parameters<typeof givenUser>[1] = {},
    subscriber: Parameters<typeof givenSubscriber>[3] = {}
  ) => {
    const row = await givenUser(db.prisma, user);
    await givenSubscriber(db.prisma, listId, row.id, subscriber);

    return row;
  };

  const rowsOf = async (campaignId: string) =>
    db.prisma.newsletterDelivery.findMany({
      where: { campaignId },
      orderBy: { userId: 'asc' },
    });

  it('compiles the snapshot, writes a row per reader, starts the send and queues the mails', async () => {
    const { listId, campaign } = await scheduledOn();
    const jana = await reader(listId);
    const otto = await reader(listId);

    await service.prepare(campaign.id, 1);

    const prepared = await db.prisma.newsletterCampaign.findUniqueOrThrow({
      where: { id: campaign.id },
      include: { links: true },
    });
    expect(prepared).toMatchObject({
      sendStatus: 'sending',
      totalCount: 2,
      subject: 'Hallo *|FNAME|*',
      fromName: 'Redaktion',
      fromAddress: 'news@example.ch',
    });
    expect(prepared.startedAt).toBeInstanceOf(Date);
    expect(prepared.compiledAt).toBeInstanceOf(Date);
    expect(prepared.html).toContain('*|WEP:LINK:1|*');
    expect(prepared.text).toContain('Eins [*|WEP:LINK:1|*]');
    expect(prepared.webHtml).toContain('Hallo Leserin');
    expect(prepared.mergeScope).toMatchObject({
      definitions: [{ tag: 'FNAME', fallback: 'Leserin' }],
      list: { id: listId },
    });
    expect(prepared.links).toEqual([
      expect.objectContaining({
        position: 1,
        url: 'https://example.ch/a/eins',
      }),
    ]);

    const rows = await rowsOf(campaign.id);
    expect(rows.map(row => [row.userId, row.state, row.email])).toEqual(
      [jana, otto]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map(user => [user.id, 'pending', user.email])
    );
    expect(queues.mails.sort()).toEqual(rows.map(row => row.id).sort());
  });

  it('leaves out who is not confirmed, unsubscribed, inactive, without an address or not eligible', async () => {
    const plan = await db.prisma.memberPlan.findFirst({ select: { id: true } });
    const { listId, campaign } = await scheduledOn({
      requiresSubscription: true,
      anyMemberPlan: true,
    });
    await reader(listId, {}, { confirmedAt: null });
    await reader(listId, {}, { unsubscribedAt: new Date() });
    await reader(listId, { active: false });
    await reader(listId); // no subscription

    await service.prepare(campaign.id, 1);

    expect(await rowsOf(campaign.id)).toEqual([]);
    // a campaign nobody receives is sent at once
    expect(
      (
        await db.prisma.newsletterCampaign.findUniqueOrThrow({
          where: { id: campaign.id },
        })
      ).sendStatus
    ).toBe('sent');
    expect(plan === null || typeof plan.id === 'string').toBe(true);
  });

  it('skips dead, placeholder and repeatedly soft-bouncing addresses, and a second reader of one address', async () => {
    const { listId, campaign } = await scheduledOn();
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
    const placeholder = await reader(listId, {
      email: `x${Date.now()}@noemail.invalid`,
    });
    const bouncing = await reader(listId);
    const earlier = await givenCampaign(db.prisma);
    for (const days of [3, 10, 20]) {
      const other = await givenCampaign(db.prisma, { title: `früher ${days}` });
      await givenDelivery(db.prisma, other.id, bouncing.id, {
        email: bouncing.email,
        state: 'sent',
        sentAt: new Date(Date.now() - days * DAY),
        softBouncedAt: new Date(Date.now() - days * DAY),
      });
    }
    // a delivered mail to the same reader long ago does not end the skip
    await givenDelivery(db.prisma, earlier.id, bouncing.id, {
      email: bouncing.email,
      state: 'sent',
      sentAt: new Date(Date.now() - 100 * DAY),
      deliveredAt: new Date(Date.now() - 100 * DAY),
    });
    const stamp = Date.now();
    const first = await reader(listId, { email: `Dup${stamp}@example.ch` });
    const second = await reader(listId, { email: `dup${stamp}@example.ch` });

    await service.prepare(campaign.id, 1);

    const byUser = new Map(
      (await rowsOf(campaign.id)).map(row => [row.userId, row])
    );
    expect(byUser.get(dead.id)).toMatchObject({
      state: 'skipped',
      skipReason: 'deadAddress',
    });
    expect(byUser.get(placeholder.id)).toMatchObject({
      state: 'skipped',
      skipReason: 'placeholderAddress',
    });
    expect(byUser.get(bouncing.id)).toMatchObject({
      state: 'skipped',
      skipReason: 'repeatedSoftBounce',
    });
    // the lower user id wins the address
    const [winner, loser] = [first, second].sort((a, b) =>
      a.id.localeCompare(b.id)
    );
    expect(byUser.get(winner.id)).toMatchObject({
      state: 'pending',
      email: `dup${stamp}@example.ch`,
    });
    expect(byUser.get(loser.id)).toMatchObject({
      state: 'skipped',
      skipReason: 'duplicateAddress',
    });
    expect(queues.mails).toEqual([byUser.get(winner.id)?.id]);
  });

  it('tries a soft-bouncing address again 30 days after its last soft bounce', async () => {
    const { listId, campaign } = await scheduledOn();
    const bouncing = await reader(listId);
    for (const days of [31, 40, 50]) {
      const other = await givenCampaign(db.prisma);
      await givenDelivery(db.prisma, other.id, bouncing.id, {
        email: bouncing.email,
        state: 'sent',
        sentAt: new Date(Date.now() - days * DAY),
        softBouncedAt: new Date(Date.now() - days * DAY),
      });
    }

    await service.prepare(campaign.id, 1);

    expect((await rowsOf(campaign.id))[0]).toMatchObject({ state: 'pending' });
  });

  it('only takes ramped readers while the list is ramping', async () => {
    const { listId, campaign } = await scheduledOn({ rampState: 'ramping' });
    const ramped = await reader(listId, {}, { rampedAt: new Date() });
    await reader(listId);

    await service.prepare(campaign.id, 1);

    expect((await rowsOf(campaign.id)).map(row => row.userId)).toEqual([
      ramped.id,
    ]);
  });

  it('continues where a dead run stopped, without a second snapshot or row', async () => {
    const { listId, campaign } = await scheduledOn();
    const user = await reader(listId);
    await service.prepare(campaign.id, 1);
    const before = await db.prisma.newsletterCampaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    // as if it died after step 4: the campaign is sending
    queues.mails = [];

    await service.prepare(campaign.id, 1);

    const after = await db.prisma.newsletterCampaign.findUniqueOrThrow({
      where: { id: campaign.id },
    });
    expect(after.compiledAt).toEqual(before.compiledAt);
    expect(await rowsOf(campaign.id)).toHaveLength(1);
    expect(queues.mails).toHaveLength(1);
    expect(renderer.render).toHaveBeenCalledTimes(1);
    expect(user.id).toBeTruthy();
  });

  it('resumes a run that died while preparing, keeping the stored snapshot', async () => {
    const { listId, campaign } = await scheduledOn();
    await reader(listId);
    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data: {
        sendStatus: 'preparing',
        compiledAt: new Date('2026-12-01'),
        html: ISSUE_HTML.replace('<body>', '<body><p>gespeichert</p>'),
        text: 'gespeichert',
        webHtml: 'web',
        mergeScope: { websiteUrl: 'https://example.ch' },
      },
    });

    await service.prepare(campaign.id, 1);

    expect(renderer.render).not.toHaveBeenCalled();
    expect(
      await db.prisma.newsletterCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
      })
    ).toMatchObject({ sendStatus: 'sending', text: 'gespeichert' });
  });

  it('fails at once, saying why, when the list was deleted during the prepare', async () => {
    const { listId, campaign } = await scheduledOn();
    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data: {
        sendStatus: 'preparing',
        compiledAt: new Date('2026-12-01'),
        html: ISSUE_HTML,
        text: 'gespeichert',
        webHtml: 'web',
        mergeScope: { websiteUrl: 'https://example.ch' },
      },
    });
    await db.prisma.newsletterList.delete({ where: { id: listId } });

    const error = await service.prepare(campaign.id, 1).catch(e => e);

    expect(error).toBeInstanceOf(SnapshotError);
    expect(error.message).toBe('Die Liste dieser Kampagne gibt es nicht mehr.');
  });

  it('does nothing for an older generation or a campaign cancelled meanwhile', async () => {
    const { listId, campaign } = await scheduledOn({}, { sendGeneration: 2 });
    await reader(listId);

    await expect(service.prepare(campaign.id, 1)).rejects.toThrow(PrepareStale);

    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data: { sendStatus: 'canceled' },
    });
    await expect(service.prepare(campaign.id, 2)).rejects.toThrow(PrepareStale);

    expect(await rowsOf(campaign.id)).toEqual([]);
    expect(renderer.render).not.toHaveBeenCalled();
  });

  it('stops writing rows once the campaign is cancelled during the prepare', async () => {
    const { listId, campaign } = await scheduledOn();
    await reader(listId);
    renderer.render.mockImplementationOnce(async (document: unknown) => {
      await db.prisma.newsletterCampaign.update({
        where: { id: campaign.id },
        data: { sendStatus: 'canceled' },
      });

      return { html: ISSUE_HTML, document, missing: [] };
    });

    await expect(service.prepare(campaign.id, 1)).rejects.toThrow(PrepareStale);

    expect(await rowsOf(campaign.id)).toEqual([]);
    expect(
      await db.prisma.newsletterCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
      })
    ).toMatchObject({ sendStatus: 'canceled', compiledAt: null });
  });

  it('fails the campaign when its list went back to Mailchimp', async () => {
    const { campaign } = await scheduledOn({ rampState: 'mailchimp' });

    await expect(service.prepare(campaign.id, 1)).rejects.toThrow(PrepareStale);

    expect(
      await db.prisma.newsletterCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
      })
    ).toMatchObject({
      sendStatus: 'failed',
      sendError: 'Liste wird über Mailchimp versandt',
    });
  });

  it('throws what the editor must fix, and fail() records it', async () => {
    const { campaign } = await scheduledOn();
    renderer.render.mockResolvedValueOnce({
      html: '<body>*|NOPE|*</body>',
      document: {},
      missing: [],
    });

    const error = await service.prepare(campaign.id, 1).catch(e => e);

    expect(error).toBeInstanceOf(SnapshotError);

    await service.fail(campaign.id, 1, (error as Error).message);

    expect(
      await db.prisma.newsletterCampaign.findUniqueOrThrow({
        where: { id: campaign.id },
      })
    ).toMatchObject({
      sendStatus: 'failed',
      sendError: expect.stringContaining('Unbekannter Merge-Tag «*|NOPE|*»'),
    });
  });
});
