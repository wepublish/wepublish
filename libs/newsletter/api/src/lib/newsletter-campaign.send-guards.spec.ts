import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { NewsletterCampaignService } from './newsletter-campaign.service';
import { NewsletterMailchimpService } from './newsletter-mailchimp.service';
import { NewsletterMergeService } from './newsletter-merge.service';
import { NewsletterRenderService } from './newsletter-render.service';
import { givenCampaign, givenList, ISSUE_DOCUMENT } from './send/send.fixtures';

const EDITED = { ...ISSUE_DOCUMENT, preheader: 'Neu' };

describe('NewsletterCampaignService while a send is on (database)', () => {
  let db: TestDatabase;
  let service: NewsletterCampaignService;
  let mailchimp: {
    editUrls: ReturnType<typeof vi.fn>;
    pushDraft: ReturnType<typeof vi.fn>;
  };

  beforeAll(async () => {
    db = await createTestDatabase();
  }, 300_000);

  afterAll(() => db?.drop());

  beforeEach(() => {
    mailchimp = { editUrls: vi.fn(async () => undefined), pushDraft: vi.fn() };
    service = new NewsletterCampaignService(
      db.prisma,
      {
        render: vi.fn(async () => ({
          html: '<p/>',
          document: ISSUE_DOCUMENT,
          missing: [],
        })),
      } as unknown as NewsletterRenderService,
      mailchimp as unknown as NewsletterMailchimpService,
      {
        smtpProblems: vi.fn(async () => []),
      } as unknown as NewsletterMergeService
    );
  });

  describe('update', () => {
    it.each(['preparing', 'sending', 'paused'] as const)(
      'refuses a document change while %s',
      async sendStatus => {
        const campaign = await givenCampaign(db.prisma, { sendStatus });

        await expect(
          service.update(campaign.id, { document: EDITED })
        ).rejects.toThrow(
          'Während des Versands lässt sich die Kampagne nicht ändern'
        );
      }
    );

    it('refuses any change for good once the send started', async () => {
      const campaign = await givenCampaign(db.prisma, {
        sendStatus: 'canceled',
        startedAt: new Date(),
      });

      await expect(
        service.update(campaign.id, { document: EDITED })
      ).rejects.toThrow('Diese Kampagne wurde schon versandt');
    });

    it('lets a scheduled campaign be edited: its snapshot is compiled later', async () => {
      const campaign = await givenCampaign(db.prisma, {
        sendStatus: 'scheduled',
      });

      const updated = await service.update(campaign.id, {
        title: 'Neu',
        document: EDITED,
      });

      expect(updated.title).toBe('Neu');
      expect(updated.document.preheader).toBe('Neu');
    });

    it('switches the channel and picks the list of a campaign never scheduled', async () => {
      const list = await givenList(db.prisma);
      const campaign = await givenCampaign(db.prisma, { channel: 'mailchimp' });

      const updated = await service.update(campaign.id, {
        document: ISSUE_DOCUMENT,
        channel: 'smtp',
        listId: list.id,
      });

      expect(updated).toMatchObject({ channel: 'smtp', listId: list.id });
    });

    it('refuses a channel change once scheduled, or once pushed to Mailchimp', async () => {
      const scheduled = await givenCampaign(db.prisma, {
        sendStatus: 'scheduled',
      });
      const pushed = await givenCampaign(db.prisma, {
        channel: 'mailchimp',
        mailchimpCampaignId: 'mc-1',
      });

      await expect(
        service.update(scheduled.id, {
          document: ISSUE_DOCUMENT,
          channel: 'mailchimp',
        })
      ).rejects.toThrow('Der Versandweg lässt sich nicht mehr ändern');
      await expect(
        service.update(pushed.id, { document: ISSUE_DOCUMENT, channel: 'smtp' })
      ).rejects.toThrow('Der Versandweg lässt sich nicht mehr ändern');
    });

    it('refuses a list that does not exist', async () => {
      const campaign = await givenCampaign(db.prisma);

      await expect(
        service.update(campaign.id, {
          document: ISSUE_DOCUMENT,
          listId: '01900000-0000-7000-8000-000000000000',
        })
      ).rejects.toThrow('Diese Liste gibt es nicht');
    });
  });

  it.each(['scheduled', 'preparing', 'sending', 'paused'] as const)(
    'refuses to archive a campaign that is %s',
    async sendStatus => {
      const campaign = await givenCampaign(db.prisma, { sendStatus });

      await expect(service.archive(campaign.id)).rejects.toThrow(
        'Eine geplante oder laufende Kampagne lässt sich nicht archivieren'
      );
    }
  );

  it('archives a sent campaign', async () => {
    const campaign = await givenCampaign(db.prisma, { sendStatus: 'sent' });

    await expect(service.archive(campaign.id)).resolves.toMatchObject({
      status: 'archived',
    });
  });

  it('never pushes an SMTP campaign to Mailchimp', async () => {
    const campaign = await givenCampaign(db.prisma, { channel: 'smtp' });

    await expect(service.publish(campaign.id)).rejects.toThrow(
      'Diese Kampagne wird über SMTP versandt'
    );
    expect(mailchimp.pushDraft).not.toHaveBeenCalled();
  });

  it('duplicates title, document, channel and list, and nothing of the send', async () => {
    const list = await givenList(db.prisma);
    const campaign = await givenCampaign(db.prisma, {
      listId: list.id,
      sendStatus: 'sent',
      startedAt: new Date(),
      subject: 'Betreff',
    });

    const copy = await service.duplicate(campaign.id);

    expect(copy).toMatchObject({
      title: 'Ausgabe (Kopie)',
      channel: 'smtp',
      listId: list.id,
      sendStatus: null,
      startedAt: null,
      subject: null,
    });
  });
});
