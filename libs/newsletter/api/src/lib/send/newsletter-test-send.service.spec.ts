import { URLAdapter } from '@wepublish/nest-modules';
import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { NewsletterRenderService } from '../newsletter-render.service';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NewsletterSnapshotService } from './newsletter-snapshot.service';
import { NewsletterTestSendService } from './newsletter-test-send.service';
import { NewsletterTransport } from './newsletter-transport.service';
import {
  givenCampaign,
  givenList,
  givenSender,
  givenUser,
  ISSUE_HTML,
} from './send.fixtures';
import { SmtpSendError } from './smtp-transport';

const tokens = new NewsletterTokens(
  new Map([[1, Buffer.from('k'.repeat(32))]])
);

describe('NewsletterTestSendService (database)', () => {
  let db: TestDatabase;
  let sent: { envelope: { from: string; to: string }; raw: string }[];
  let transport: { send: ReturnType<typeof vi.fn> };
  let renderer: { render: ReturnType<typeof vi.fn> };
  let service: NewsletterTestSendService;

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
    sent = [];
    transport = {
      send: vi.fn(async (envelope, raw: Buffer) => {
        sent.push({ envelope, raw: raw.toString('utf8') });
        return { response: '250 OK' };
      }),
    };
    renderer = {
      render: vi.fn(async (document: unknown) => ({
        html: ISSUE_HTML,
        document,
        missing: [],
      })),
    };
    service = new NewsletterTestSendService(
      db.prisma,
      new NewsletterSnapshotService(
        db.prisma,
        renderer as unknown as NewsletterRenderService,
        new URLAdapter('https://example.ch'),
        'http://localhost:4000',
        tokens
      ),
      transport as unknown as NewsletterTransport,
      tokens
    );
  });

  const smtpCampaign = async () => {
    const list = await givenList(db.prisma);
    return givenCampaign(db.prisma, { listId: list.id, subject: null });
  };

  it('sends the issue with the fallbacks, marked as a test, and leaves no rows', async () => {
    const campaign = await smtpCampaign();

    await expect(
      service.send(campaign.id, [
        ' Test@Example.ch ',
        'test@example.ch',
        'b@example.ch',
      ])
    ).resolves.toEqual(['test@example.ch', 'b@example.ch']);

    expect(sent.map(({ envelope }) => envelope.to)).toEqual([
      'test@example.ch',
      'b@example.ch',
    ]);
    expect(sent[0].raw).toContain('Subject: [Test] Ausgabe');
    expect(sent[0].raw).toContain('Hallo Leserin');
    expect(sent[0].raw).toMatch(
      /^List-Unsubscribe: <http:\/\/localhost:4000\/nl\/test-unsubscribe>/m
    );
    expect(sent[0].raw).not.toMatch(/^x-mailin-custom/im);
    expect(
      await db.prisma.newsletterDelivery.count({
        where: { campaignId: campaign.id },
      })
    ).toBe(0);
  });

  it('fills the merge fields with one reader’s values when asked', async () => {
    const campaign = await smtpCampaign();
    const user = await givenUser(db.prisma, { firstName: 'Mara' });

    await service.send(campaign.id, ['test@example.ch'], user.id);

    expect(sent[0].raw).toContain('Hallo Mara');
  });

  it('uses the stored snapshot once the send compiled it', async () => {
    const campaign = await smtpCampaign();
    const scope = await new NewsletterSnapshotService(
      db.prisma,
      renderer as unknown as NewsletterRenderService,
      new URLAdapter('https://example.ch'),
      'http://localhost:4000',
      tokens
    ).scope(campaign.listId);
    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data: {
        compiledAt: new Date(),
        subject: 'Gespeichert',
        html: '<p>Aus dem Snapshot</p>',
        text: 'Aus dem Snapshot',
        mergeScope: scope as object,
      },
    });

    await service.send(campaign.id, ['test@example.ch']);

    expect(renderer.render).not.toHaveBeenCalled();
    expect(sent[0].raw).toContain('Subject: [Test] Gespeichert');
    expect(sent[0].raw).toContain('Aus dem Snapshot');
  });

  it.each([
    [{ channel: 'mailchimp' as const }, 'Mailchimp'],
    [{ listId: null }, 'Die Kampagne hat keine Liste'],
  ])('refuses a campaign with %j', async (data, message) => {
    const campaign = await smtpCampaign();
    await db.prisma.newsletterCampaign.update({
      where: { id: campaign.id },
      data,
    });

    await expect(
      service.send(campaign.id, ['test@example.ch'])
    ).rejects.toThrow(message);
    expect(sent).toEqual([]);
  });

  it.each([
    [[], 'Bitte mindestens eine Adresse angeben'],
    [['keine-adresse'], 'Ungültige Adresse: keine-adresse'],
    [
      Array.from({ length: 11 }, (_, i) => `t${i}@example.ch`),
      'Höchstens 10 Adressen',
    ],
  ])('refuses the addresses %j', async (emails, message) => {
    const campaign = await smtpCampaign();

    await expect(service.send(campaign.id, emails)).rejects.toThrow(message);
  });

  it('says which address the relay refused', async () => {
    const campaign = await smtpCampaign();
    transport.send.mockRejectedValueOnce(
      new SmtpSendError(
        'recipientRefused',
        Object.assign(new Error('Refused'), {
          response: '550 5.1.1 unknown user',
        })
      )
    );

    await expect(service.send(campaign.id, ['weg@example.ch'])).rejects.toThrow(
      'Testversand an weg@example.ch fehlgeschlagen: Refused: 550 5.1.1 unknown user'
    );
  });
});
