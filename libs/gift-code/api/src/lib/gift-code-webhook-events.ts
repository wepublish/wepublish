import { Invoice } from '@prisma/client';
import { Webhook, WebhookContext } from '@wepublish/webhook/api';
import { GiftCodeRedemptionAction } from './gift-code-redemption.model';

/**
 * Gift-code webhooks, as decorators for the methods that issue and redeem a
 * code. Both read the code after the method is done, so they report what is
 * on record, and neither payload carries the code itself.
 */

/**
 * For a method that issues the code of a paid invoice line and returns the
 * code's id, or null when this call issued nothing. Codes staff create do
 * not come this way.
 */
export const GiftCodePurchasedWebhook = () =>
  Webhook('gift_code.purchased', {
    after: async ({
      result: giftCodeId,
      prisma,
    }: WebhookContext<[string, Date], string | null>) => {
      if (!giftCodeId) {
        return null;
      }

      const giftCode = await prisma.giftCode.findUnique({
        where: { id: giftCodeId },
        select: {
          id: true,
          offerId: true,
          memberPlanId: true,
          buyerId: true,
          issuedAt: true,
          expiresAt: true,
          invoiceItem: { select: { invoiceId: true } },
        },
      });

      if (!giftCode?.issuedAt) {
        return null;
      }

      return {
        giftCodeId: giftCode.id,
        offerId: giftCode.offerId,
        memberPlanId: giftCode.memberPlanId,
        userId: giftCode.buyerId,
        invoiceId: giftCode.invoiceItem?.invoiceId ?? null,
        issuedAt: giftCode.issuedAt.toISOString(),
        expiresAt: giftCode.expiresAt?.toISOString() ?? null,
      };
    },
    dedupeKey: ({ giftCodeId }) => `gift_code.purchased:${giftCodeId}`,
  });

type Redemption = {
  action: GiftCodeRedemptionAction;
  invoice: Pick<Invoice, 'id'> | null;
};

/**
 * For a method that redeems a code and returns what the code did and the
 * invoice it paid. The code is found by that invoice: one code pays one.
 */
export const GiftCodeRedeemedWebhook = () =>
  Webhook('gift_code.redeemed', {
    after: async ({
      result: { action, invoice },
      prisma,
    }: WebhookContext<[string, string], Redemption>) => {
      if (!invoice) {
        return null;
      }

      const giftCode = await prisma.giftCode.findUnique({
        where: { redeemedInvoiceId: invoice.id },
        select: {
          id: true,
          memberPlanId: true,
          redeemedAt: true,
          redeemedByUserId: true,
          redeemedSubscriptionId: true,
        },
      });

      if (
        !giftCode?.redeemedAt ||
        !giftCode.redeemedByUserId ||
        !giftCode.redeemedSubscriptionId
      ) {
        return null;
      }

      return {
        giftCodeId: giftCode.id,
        memberPlanId: giftCode.memberPlanId,
        userId: giftCode.redeemedByUserId,
        action,
        subscriptionId: giftCode.redeemedSubscriptionId,
        invoiceId: invoice.id,
        redeemedAt: giftCode.redeemedAt.toISOString(),
      };
    },
    dedupeKey: ({ giftCodeId }) => `gift_code.redeemed:${giftCodeId}`,
  });
