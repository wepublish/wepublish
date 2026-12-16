import { NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { NewsletterMergeService } from './newsletter-merge.service';

const FOOTER = '<a href="*|UNSUB|*">Abmelden</a> *|LIST:ADDRESSLINE|*';

const definitions = [
  { tag: 'FNAME', expression: 'user.firstName', fallback: 'Leserin' },
  { tag: 'ABO', expression: 'active_abo', fallback: '' },
];

const setup = () => {
  const prisma = {
    newsletterMergeField: { findMany: vi.fn(async () => definitions) },
    newsletterList: {
      findMany: vi.fn(async () => [
        { id: '0190f5a2-b3c4-4d5e-8f6a-7b8c9d0e1f2a' },
      ]),
    },
    user: {
      findMany: vi.fn(async () => [
        { id: 'user-1', email: 'jane@example.ch', firstName: '', name: 'Doe' },
      ]),
    },
    subscription: {
      findMany: vi.fn(async () => [
        {
          id: 'sub-1',
          userID: 'user-1',
          memberPlanID: 'plan-1',
          confirmed: true,
          paidUntil: new Date(Date.now() + 86_400_000),
          startsAt: new Date('2026-01-01'),
          autoRenew: true,
          memberPlan: { slug: 'jahresabo' },
          paymentMethod: { slug: 'bexio', gracePeriod: 0 },
          deactivation: null,
          replacesSubscriptionID: null,
        },
      ]),
    },
  };

  return {
    prisma,
    service: new NewsletterMergeService(prisma as unknown as PrismaClient),
  };
};

describe('NewsletterMergeService', () => {
  describe('smtpProblems', () => {
    it('names what a send over SMTP could not fill', async () => {
      const { service } = setup();

      await expect(
        service.smtpProblems(
          `<p>*|FNAME|* *|MMERGE9|*</p><a href="*|FORWARD|*">x</a>${FOOTER}`
        )
      ).resolves.toEqual([
        'Unbekannter Merge-Tag «*|MMERGE9|*»',
        '«*|FORWARD|*» gibt es beim Versand über SMTP nicht',
      ]);
    });

    it('knows the lists a condition may name', async () => {
      const { service } = setup();

      await expect(
        service.smtpProblems(
          `*|INLIST:0190F5A2B3C44D5E8F6A7B8C9D0E1F2A|*x*|END:INLIST|*${FOOTER}`
        )
      ).resolves.toEqual([]);
    });

    it('reports a tag it cannot read as the one problem', async () => {
      const { service } = setup();

      await expect(
        service.smtpProblems(`*|IF:FNAME=Jane|*x${FOOTER}`)
      ).resolves.toEqual([
        'Bedingung «*|IF:FNAME=Jane|*» wird nicht geschlossen',
      ]);
    });
  });

  describe('preview', () => {
    it("fills the merge fields with the reader's values and leaves the rest to Mailchimp", async () => {
      const { service } = setup();

      await expect(
        service.preview(
          '<p>Hallo *|FNAME|*, *|ABO|*</p>' +
            '*|IF:ABO=1|*<p>Danke</p>*|END:IF|*' +
            '*|INTERESTED:Kundschaft:Neu|*<p>Neu</p>*|END:INTERESTED|*' +
            FOOTER,
          'user-1'
        )
      ).resolves.toBe(
        '<p>Hallo Leserin, 1</p><p>Danke</p>' +
          '*|INTERESTED:Kundschaft:Neu|*<p>Neu</p>*|END:INTERESTED|*' +
          FOOTER
      );
    });

    it('refuses an unknown reader', async () => {
      const { prisma, service } = setup();
      prisma.user.findMany.mockResolvedValue([]);

      await expect(service.preview('<p></p>', 'nope')).rejects.toThrow(
        NotFoundException
      );
    });
  });
});
