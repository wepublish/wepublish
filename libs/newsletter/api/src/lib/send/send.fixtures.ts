/**
 * Rows for the send's database specs (createTestDatabase). Not used by the
 * running API.
 */
import {
  NewsletterCampaignChannel,
  NewsletterDeliveryState,
  NewsletterSendStatus,
  Prisma,
  PrismaClient,
} from '@prisma/client';
import { NewsletterJobState } from '../queue/newsletter-queues';

let counter = 0;
const next = () => `${Date.now().toString(36)}${(++counter).toString(36)}`;

export const ISSUE_DOCUMENT = {
  preheader: '',
  blocks: [{ type: 'divider' }],
};

/** What a fake renderer gives for any document. */
export const ISSUE_HTML = [
  '<html><body>',
  '<p>Hallo *|FNAME|*</p>',
  '<p><a href="https://example.ch/a/eins">Eins</a></p>',
  '<p><a href="*|UNSUB|*">Abmelden</a> *|LIST:ADDRESSLINE|*</p>',
  '</body></html>',
].join('');

export const givenUser = (
  prisma: PrismaClient,
  data: Partial<Prisma.UserUncheckedCreateInput> = {}
) => {
  const id = next();

  return prisma.user.create({
    data: {
      email: `reader-${id}@example.ch`,
      name: `Reader ${id}`,
      firstName: 'Jana',
      password: 'x',
      active: true,
      roleIDs: [],
      ...data,
    },
  });
};

export const givenList = (
  prisma: PrismaClient,
  data: Partial<Prisma.NewsletterListUncheckedCreateInput> = {}
) => {
  const id = next();

  return prisma.newsletterList.create({
    data: { name: `Liste ${id}`, slug: `liste-${id}`, ...data },
  });
};

export const givenSubscriber = (
  prisma: PrismaClient,
  listId: string,
  userId: string,
  data: Partial<Prisma.NewsletterSubscriberUncheckedCreateInput> = {}
) =>
  prisma.newsletterSubscriber.create({
    data: {
      listId,
      userId,
      source: 'self',
      subscribedAt: new Date('2026-01-01'),
      confirmedAt: new Date('2026-01-01'),
      ...data,
    },
  });

export const givenCampaign = (
  prisma: PrismaClient,
  data: Partial<Prisma.NewsletterCampaignUncheckedCreateInput> = {}
) =>
  prisma.newsletterCampaign.create({
    data: {
      title: 'Ausgabe',
      document: ISSUE_DOCUMENT,
      channel: NewsletterCampaignChannel.smtp,
      ...data,
    },
  });

export const givenSender = (
  prisma: PrismaClient,
  data: Partial<Prisma.SettingNewsletterSenderUncheckedCreateInput> = {}
) =>
  prisma.settingNewsletterSender.create({
    data: {
      smtpHost: '127.0.0.1',
      smtpPort: 2525,
      smtpTls: 'starttls',
      fromName: 'Redaktion',
      fromAddress: 'news@example.ch',
      organisationName: 'Verlag AG',
      postalAddress: 'Hauptgasse 1\n3000 Bern',
      ...data,
    },
  });

export const givenDelivery = (
  prisma: PrismaClient,
  campaignId: string,
  userId: string,
  data: Partial<Prisma.NewsletterDeliveryUncheckedCreateInput> = {}
) =>
  prisma.newsletterDelivery.create({
    data: {
      campaignId,
      userId,
      email: `${userId}@example.ch`,
      state: NewsletterDeliveryState.pending,
      ...data,
    },
  });

/** A stand-in for `NewsletterQueues`: records what was added and removed. */
export class FakeNewsletterQueues {
  available = true;
  prepared: { campaignId: string; generation: number; delay: number }[] = [];
  mails: string[] = [];
  removed: { campaignId: string; generation: number }[] = [];
  jobStates = new Map<string, NewsletterJobState>();

  async addPrepare(campaignId: string, generation: number, delay: number) {
    this.prepared.push({ campaignId, generation, delay });
  }

  async addMails(ids: string[]) {
    this.mails.push(...ids);
  }

  async prepareJobState(campaignId: string, generation: number) {
    return (
      this.jobStates.get(`prepare-${campaignId}-${generation}`) ?? 'missing'
    );
  }

  async mailJobState(deliveryId: string) {
    return this.jobStates.get(deliveryId) ?? 'missing';
  }

  async removePrepare(
    campaignId: string,
    generation: number,
    states: NewsletterJobState[] = ['waiting', 'delayed', 'prioritized']
  ) {
    const state = await this.prepareJobState(campaignId, generation);

    if (!states.includes(state)) {
      return false;
    }

    this.removed.push({ campaignId, generation });
    this.jobStates.delete(`prepare-${campaignId}-${generation}`);

    return true;
  }

  async status() {
    return 'reachable' as const;
  }
}

export const statusOf = async (prisma: PrismaClient, id: string) =>
  (await prisma.newsletterCampaign.findUniqueOrThrow({ where: { id } }))
    .sendStatus as NewsletterSendStatus | null;
