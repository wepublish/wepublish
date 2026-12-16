import { PrismaClient } from '@prisma/client';
import { URLAdapter } from '@wepublish/nest-modules';
import { NewsletterRenderService } from '../newsletter-render.service';
import { NewsletterTokens } from '../tokens/newsletter-token';
import {
  NewsletterSnapshotService,
  SnapshotError,
} from './newsletter-snapshot.service';

const LIST_ID = '0190f5a2-b3c4-4d5e-8f6a-7b8c9d0e1f2a';
const OTHER_LIST_ID = '0190f5a2-b3c4-4d5e-8f6a-7b8c9d0e1f2b';
const CAMPAIGN_ID = '0190f5a2-b3c4-4d5e-8f6a-000000000001';

const ISSUE = [
  '<html><body>',
  '<p>Hallo *|FNAME|*</p>',
  '<a href="https://example.ch/a/artikel">Zum Artikel</a>',
  '<a href="*|UNSUB|*">Abmelden</a> *|LIST:ADDRESSLINE|*',
  '</body></html>',
].join('');

const sender = {
  id: 'sender-1',
  fromName: 'Redaktion',
  fromAddress: 'news@example.ch',
  replyToAddress: null,
  organisationName: 'Verlag AG',
  postalAddress: 'Hauptgasse 1\n3000 Bern',
  phone: null,
  trackingBaseUrl: null,
};

const campaign = {
  id: CAMPAIGN_ID,
  title: 'Ausgabe 1',
  document: { preheader: '', blocks: [{ type: 'divider' }] },
  listId: LIST_ID,
  subject: 'Neu für *|FNAME|*',
  trackOpens: false,
  trackClicks: false,
  utmCampaign: null,
  compiledAt: null,
  webHtml: null,
};

const keys = new Map([[1, Buffer.from('k'.repeat(32))]]);

const setup = (overrides: { html?: string; missing?: string[] } = {}) => {
  const prisma = {
    newsletterMergeField: {
      findMany: vi.fn(async () => [
        { tag: 'FNAME', expression: 'user.firstName', fallback: 'Leserin' },
      ]),
    },
    settingNewsletterSender: { findFirst: vi.fn(async () => sender) },
    newsletterList: {
      findUnique: vi.fn(async () => ({
        id: LIST_ID,
        name: 'Morgenpost',
        slug: 'morgenpost',
        description: null,
      })),
      findMany: vi.fn(async () => [
        {
          id: LIST_ID,
          mailchimpInterestCategory: null,
          mailchimpInterestName: null,
        },
        {
          id: OTHER_LIST_ID,
          mailchimpInterestCategory: 'Themen',
          mailchimpInterestName: 'Kultur',
        },
      ]),
    },
    newsletterCampaign: {
      findUnique: vi.fn(async () => campaign as Record<string, unknown>),
    },
  };
  const renderer = {
    render: vi.fn(async (document: unknown) => ({
      html: overrides.html ?? ISSUE,
      document,
      missing: overrides.missing ?? [],
    })),
  };
  const service = new NewsletterSnapshotService(
    prisma as unknown as PrismaClient,
    renderer as unknown as NewsletterRenderService,
    new URLAdapter('https://example.ch'),
    'http://localhost:4000',
    new NewsletterTokens(keys)
  );

  return { prisma, renderer, service };
};

describe('NewsletterSnapshotService', () => {
  describe('compile', () => {
    it('builds the html, text, links and scope of the snapshot', async () => {
      const { service } = setup();

      const snapshot = await service.compile(campaign);

      expect(snapshot.html).toContain('href="*|WEP:LINK:1|*"');
      expect(snapshot.html).toContain('href="*|UNSUB|*"');
      expect(snapshot.links).toEqual([
        {
          position: 1,
          url: 'https://example.ch/a/artikel',
          label: 'Zum Artikel',
        },
      ]);
      expect(snapshot.text).toContain('Zum Artikel [*|WEP:LINK:1|*]');
      expect(snapshot.subject).toBe('Neu für *|FNAME|*');
      expect(snapshot.scope).toEqual({
        definitions: [
          { tag: 'FNAME', expression: 'user.firstName', fallback: 'Leserin' },
        ],
        sender: {
          fromName: 'Redaktion',
          fromAddress: 'news@example.ch',
          replyToAddress: null,
          organisationName: 'Verlag AG',
          postalAddress: 'Hauptgasse 1\n3000 Bern',
          phone: null,
        },
        list: {
          id: LIST_ID,
          name: 'Morgenpost',
          slug: 'morgenpost',
          description: null,
        },
        lists: [
          { id: LIST_ID, interest: null },
          {
            id: OTHER_LIST_ID,
            interest: { category: 'Themen', group: 'Kultur' },
          },
        ],
        websiteUrl: 'https://example.ch',
        trackingBaseUrl: 'http://localhost:4000',
      });
    });

    it('renders the web version with fallbacks, stored links and no unsubscribe link', async () => {
      const { service } = setup();

      const { webHtml } = await service.compile(campaign);

      expect(webHtml).toContain('Hallo Leserin');
      expect(webHtml).toContain('href="https://example.ch/a/artikel"');
      expect(webHtml).toContain('<a>Abmelden</a>');
      expect(webHtml).toContain('Hauptgasse 1, 3000 Bern');
      expect(webHtml).not.toContain('*|');
    });

    it("takes the sender's tracking origin over HOST_URL", async () => {
      const { prisma, service } = setup();
      prisma.settingNewsletterSender.findFirst.mockResolvedValueOnce({
        ...sender,
        trackingBaseUrl: 'https://nl.example.ch/',
      });

      const { scope } = await service.compile(campaign);

      expect(scope.trackingBaseUrl).toBe('https://nl.example.ch');
    });

    it('takes the title as subject before the schedule set one', async () => {
      const { service } = setup();

      const { subject } = await service.compile({ ...campaign, subject: null });

      expect(subject).toBe('Ausgabe 1');
    });

    it('refuses an issue with missing articles', async () => {
      const { service } = setup({ missing: ['a', 'b'] });

      await expect(service.compile(campaign)).rejects.toThrow(
        new SnapshotError([
          '2 Artikel konnten nicht geladen werden. Bitte im Editor prüfen.',
        ])
      );
    });

    it('refuses what the merge validation and the link check find', async () => {
      const { service } = setup({
        html: '<body><a href="/relativ">x</a> *|NOPE|* *|LIST:PHONE|*</body>',
      });

      await expect(service.compile(campaign)).rejects.toMatchObject({
        problems: [
          'Link "/relativ" ist keine vollständige Adresse',
          'Unbekannter Merge-Tag «*|NOPE|*»',
          '«*|LIST:PHONE|*» ist leer: beim Absender ist keine Telefonnummer hinterlegt',
          'Es fehlt ein Abmeldelink (*|UNSUB|*)',
        ],
      });
    });

    it('refuses a syntax error in the subject', async () => {
      const { service } = setup();

      await expect(
        service.compile({ ...campaign, subject: '*|IF:FNAME=x|* offen' })
      ).rejects.toThrow(SnapshotError);
    });

    it('refuses a campaign without a list or without a sender', async () => {
      const { prisma, service } = setup();

      await expect(
        service.compile({ ...campaign, listId: null })
      ).rejects.toMatchObject({ problems: ['Die Kampagne hat keine Liste'] });

      prisma.settingNewsletterSender.findFirst.mockResolvedValueOnce(
        null as never
      );

      await expect(service.compile(campaign)).rejects.toMatchObject({
        problems: ['Es ist kein Absender für Newsletter eingerichtet'],
      });
    });
  });

  describe('webVersion', () => {
    it('returns the stored web version once compiled, rendering nothing', async () => {
      const { prisma, renderer, service } = setup();
      prisma.newsletterCampaign.findUnique.mockResolvedValueOnce({
        ...campaign,
        compiledAt: new Date(),
        webHtml: '<p>so ging es raus</p>',
      });

      await expect(service.webVersion(CAMPAIGN_ID)).resolves.toBe(
        '<p>so ging es raus</p>'
      );
      expect(renderer.render).not.toHaveBeenCalled();
    });

    it('compiles the current document before the first prepare, cached for a minute', async () => {
      vi.useFakeTimers();

      try {
        const { renderer, service } = setup();

        const first = await service.webVersion(CAMPAIGN_ID);
        const second = await service.webVersion(CAMPAIGN_ID);

        expect(first).toContain('Hallo Leserin');
        expect(second).toBe(first);
        expect(renderer.render).toHaveBeenCalledTimes(1);

        vi.advanceTimersByTime(61_000);
        await service.webVersion(CAMPAIGN_ID);

        expect(renderer.render).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns null for an unknown campaign or a draft that does not compile', async () => {
      const { prisma, service } = setup({ html: '<body>*|NOPE|*</body>' });
      prisma.newsletterCampaign.findUnique.mockResolvedValueOnce(null as never);

      await expect(service.webVersion(CAMPAIGN_ID)).resolves.toBeNull();
      await expect(service.webVersion(CAMPAIGN_ID)).resolves.toBeNull();
    });

    it('links the issue page from the web version itself', async () => {
      const { service } = setup({
        html: '<body><a href="*|ARCHIVE|*">Online lesen</a> *|UNSUB|*</body>',
      });

      const html = await service.webVersion(CAMPAIGN_ID);

      expect(html).toMatch(
        /href="https:\/\/example\.ch\/newsletter\/issue\/[A-Za-z0-9_-]{40}"/
      );
    });
  });
});
