import {
  EmailQualityEventSource,
  EmailQualityEventType,
  PrismaClient,
} from '@prisma/client';
import { EmailQualityRecorder } from '@wepublish/mail/api';
import { NewsletterTokens } from '../tokens/newsletter-token';
import { NewsletterUnsubscribeService } from './newsletter-unsubscribe.service';

const DELIVERY_ID = '0190f5a2-b3c4-4d5e-8f6a-000000000101';
const CAMPAIGN_ID = '0190f5a2-b3c4-4d5e-8f6a-000000000001';
const tokens = new NewsletterTokens(
  new Map([[1, Buffer.from('k'.repeat(32))]])
);
const TOKEN = tokens.sign({ kind: 'unsubscribe', id: DELIVERY_ID });

const delivery = {
  id: DELIVERY_ID,
  userId: 'user-1',
  subscriberId: 'subscriber-1',
  email: 'jane@example.ch',
  campaign: {
    id: CAMPAIGN_ID,
    listId: 'list-1',
    list: { name: 'Morgenpost' },
    mergeScope: { list: { name: 'Morgenpost (Snapshot)' } },
  },
};

const setup = ({
  row = delivery as typeof delivery | null,
  rolledUpAt = null as Date | null,
  deliverySet = 1,
} = {}) => {
  const prisma = {
    newsletterDelivery: {
      findUnique: vi.fn(async () => row),
      updateMany: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) =>
          'unsubscribedAt' in where ? { count: deliverySet } : { count: 1 }
      ),
    },
    newsletterSubscriber: {
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    newsletterEvent: { create: vi.fn(async () => ({})) },
    $queryRaw: vi.fn(async () => [{ rolledUpAt }]),
    $transaction: vi.fn(async (run: (tx: unknown) => unknown) => run(prisma)),
  };
  const recorder = {
    recordUserSignals: vi.fn(async () => undefined),
  };
  const service = new NewsletterUnsubscribeService(
    prisma as unknown as PrismaClient,
    tokens,
    recorder as unknown as EmailQualityRecorder
  );

  return { prisma, recorder, service };
};

describe('NewsletterUnsubscribeService', () => {
  describe('unsubscribe', () => {
    it("takes the reader off the campaign's list and records it once", async () => {
      const { prisma, recorder, service } = setup();

      await expect(service.unsubscribe(TOKEN)).resolves.toEqual({
        listName: 'Morgenpost',
      });

      expect(prisma.newsletterSubscriber.updateMany).toHaveBeenCalledWith({
        where: { id: 'subscriber-1', unsubscribedAt: null },
        data: { unsubscribedAt: expect.any(Date) },
      });
      expect(prisma.newsletterDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: DELIVERY_ID, unsubscribedAt: null },
        data: { unsubscribedAt: expect.any(Date) },
      });
      // the reader had the mail (P11)
      expect(prisma.newsletterDelivery.updateMany).toHaveBeenCalledWith({
        where: { id: DELIVERY_ID, state: 'unknown' },
        data: { state: 'sent' },
      });
      expect(prisma.newsletterEvent.create).toHaveBeenCalledWith({
        data: {
          deliveryId: DELIVERY_ID,
          type: 'unsubscribe',
          occurredAt: expect.any(Date),
        },
      });
      expect(recorder.recordUserSignals).toHaveBeenCalledWith({
        userId: 'user-1',
        email: 'jane@example.ch',
        signals: [
          {
            type: EmailQualityEventType.optedOut,
            providerEventId: `newsletter:${DELIVERY_ID}:optedOut`,
          },
        ],
        source: EmailQualityEventSource.newsletter,
      });
    });

    it("falls back to the user's row on the list when the delivery lost its subscriber", async () => {
      const { prisma, service } = setup({
        row: { ...delivery, subscriberId: null as unknown as string },
      });

      await service.unsubscribe(TOKEN);

      expect(prisma.newsletterSubscriber.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', listId: 'list-1', unsubscribedAt: null },
        data: { unsubscribedAt: expect.any(Date) },
      });
    });

    it('writes no second event when the delivery was unsubscribed already', async () => {
      const { prisma, service } = setup({ deliverySet: 0 });

      await expect(service.unsubscribe(TOKEN)).resolves.toEqual({
        listName: 'Morgenpost',
      });

      expect(prisma.newsletterEvent.create).not.toHaveBeenCalled();
    });

    it('writes no event once the campaign is rolled up, and still unsubscribes', async () => {
      const { prisma, service } = setup({ rolledUpAt: new Date() });

      await service.unsubscribe(TOKEN);

      expect(prisma.newsletterSubscriber.updateMany).toHaveBeenCalled();
      expect(prisma.newsletterDelivery.updateMany).toHaveBeenCalledTimes(2);
      expect(prisma.newsletterEvent.create).not.toHaveBeenCalled();
    });

    it('does nothing for a broken token, another kind of token or an unknown delivery', async () => {
      const { prisma, service } = setup({ row: null });

      await expect(service.unsubscribe('kaputt')).resolves.toBeNull();
      await expect(
        service.unsubscribe(tokens.sign({ kind: 'open', id: DELIVERY_ID }))
      ).resolves.toBeNull();
      await expect(service.unsubscribe(TOKEN)).resolves.toBeNull();

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('answers null without a key', async () => {
      const { prisma } = setup();
      const service = new NewsletterUnsubscribeService(
        prisma as unknown as PrismaClient,
        null,
        null
      );

      await expect(service.unsubscribe(TOKEN)).resolves.toBeNull();
    });
  });

  describe('info', () => {
    it('names the list and nothing personal, and changes nothing', async () => {
      const { prisma, service } = setup();

      await expect(service.info(TOKEN)).resolves.toEqual({
        listName: 'Morgenpost',
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('takes the name from the snapshot when the list is gone', async () => {
      const { service } = setup({
        row: {
          ...delivery,
          campaign: { ...delivery.campaign, list: null as never },
        },
      });

      await expect(service.info(TOKEN)).resolves.toEqual({
        listName: 'Morgenpost (Snapshot)',
      });
    });

    it('answers null for a broken token', async () => {
      const { service } = setup();

      await expect(service.info('x'.repeat(40))).resolves.toBeNull();
    });
  });
});
