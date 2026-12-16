import { createTestDatabase, TestDatabase } from '@wepublish/testing/prisma';
import { URLAdapter } from '@wepublish/nest-modules';
import {
  HONEYPOT_POSITION,
  NewsletterTokens,
} from '../tokens/newsletter-token';
import {
  givenCampaign,
  givenDelivery,
  givenList,
  givenUser,
} from '../send/send.fixtures';
import { NewsletterHitService } from './newsletter-hit.service';

const tokens = new NewsletterTokens(
  new Map([[1, Buffer.from('k'.repeat(32))]])
);

describe('NewsletterHitService (database)', () => {
  let db: TestDatabase;
  let service: NewsletterHitService;
  let deliveryId: string;

  beforeAll(async () => {
    db = await createTestDatabase();
    const list = await givenList(db.prisma);
    const user = await givenUser(db.prisma);
    const campaign = await givenCampaign(db.prisma, { listId: list.id });
    await db.prisma.newsletterLink.createMany({
      data: [
        {
          campaignId: campaign.id,
          position: 1,
          url: 'https://example.ch/a/eins?utm_source=newsletter',
        },
        { campaignId: campaign.id, position: 2, url: 'javascript:alert(1)' },
      ],
    });
    deliveryId = (await givenDelivery(db.prisma, campaign.id, user.id)).id;
    service = new NewsletterHitService(
      db.prisma,
      new URLAdapter('https://example.ch/'),
      tokens
    );
  }, 300_000);

  afterAll(() => db?.drop());

  const click = (link: number, id = deliveryId) =>
    tokens.sign({ kind: 'click', id, link });

  it('sends a click to the stored URL of its position', async () => {
    await expect(service.clickTarget(click(1))).resolves.toBe(
      'https://example.ch/a/eins?utm_source=newsletter'
    );
  });

  it('sends the honeypot, a broken token and an unknown link to the website', async () => {
    await expect(service.clickTarget(click(HONEYPOT_POSITION))).resolves.toBe(
      'https://example.ch'
    );
    await expect(service.clickTarget(click(1).slice(0, 20))).resolves.toBe(
      'https://example.ch'
    );
    await expect(service.clickTarget(click(7))).resolves.toBe(
      'https://example.ch'
    );
    await expect(
      service.clickTarget(tokens.sign({ kind: 'unsubscribe', id: deliveryId }))
    ).resolves.toBe('https://example.ch');
  });

  it('never redirects to anything but http(s), whatever is stored', async () => {
    await expect(service.clickTarget(click(2))).resolves.toBe(
      'https://example.ch'
    );
  });

  it('sends every click to the website without a tracking key', async () => {
    const untracked = new NewsletterHitService(
      db.prisma,
      new URLAdapter('https://example.ch/'),
      null
    );

    await expect(untracked.clickTarget(click(1))).resolves.toBe(
      'https://example.ch'
    );
  });
});
