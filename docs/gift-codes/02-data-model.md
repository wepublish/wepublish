# Data model

All changes are in `libs/api/prisma/schema.prisma`, in one migration
`20261111120000_add_sellables_and_gift_codes`, with CHECK constraints appended
by hand to its `migration.sql` (the same approach as `20260526154307_add_vouchers`). The
migration only adds tables and nullable columns. It needs no backfill and
rewrites no large table.

## Enums

```prisma
enum SellableKind {
  giftCode @map("gift-code")
}

enum GiftCodeCancellationReason {
  manual          @map("manual")
  chargeback      @map("chargeback")
  invoiceCanceled @map("invoice-canceled")
}
```

The existing `ProductType` enum (`Subscription | Donation` on `MemberPlan`) is
left alone. Despite its name it is a member plan flag and has nothing to do
with sellables.

`invoiceCanceled` covers the unpaid auto-cancel and an admin canceling the
invoice. `manual` is the editor's Cancel on the code itself.

## Changes to existing models

`InvoiceItem` gets:

```prisma
fulfilledAt DateTime? @db.Timestamptz(3)
revokedAt   DateTime? @db.Timestamptz(3)
giftCode    GiftCode?
```

The markers stay per item, because an invoice may sell several items of one
kind and each is fulfilled or revoked on its own. The
two markers are generic completion markers, written with
`updateMany where marker IS NULL` after the handler ran; how they are used is
in [01-selling-things.md](01-selling-things.md#completion-markers).

`Invoice` gets a buyer and the kind it sells:

```prisma
userID String?
user   User?   @relation("InvoiceBuyer", fields: [userID], references: [id], onDelete: SetNull)
sellableKind SellableKind?
@@index([userID])
@@index([sellableKind])
```

Only sellable invoices set them in V1, so nothing is backfilled. Subscription
invoices keep `sellableKind` null
([D31](decisions.md#d31-one-sellable-kind-per-invoice)).
`scheduledDeactivationAt` stays NOT NULL. On a sellable invoice it means
"cancel if still unpaid at this time" and is set to now + 14 days. Every
subscription query in the periodic job already filters
`subscriptionID: {not: null}`, so they never see these rows.

Back-relations: `User.invoices` ("InvoiceBuyer"), `User.boughtGiftCodes`
("GiftCodeBuyer"), `User.redeemedGiftCodes` ("GiftCodeRedeemer"),
`MemberPlan.giftCodeOffers`, `MemberPlan.giftCodes`, `Image.giftCodeOffers`,
`Subscription.redeemedGiftCodes` (a list), `Invoice.redeemedGiftCode`.

`Payment.invoiceID` still has no FK. That is out of scope.

The mails came later, in `20261118120000_add_gift_code_mails`
([D46](decisions.md#d46-offers-choose-the-gift-code-mails)): two nullable
columns on the offer (below), `MailLogType.giftCode` for the mail log, and
`MailTemplateContext.giftCodePurchase` and `giftCodeRedemption` for the
template editor. `MailTemplate` gets the back-relations
`giftCodeOfferPurchaseMails` and `giftCodeOfferRedemptionMails`.

## GiftCodeOffer (`gift-codes.offers`)

What an editor sets up: one plan, one periodicity, and how it is presented.

```prisma
model GiftCodeOffer {
  id                     String             @id @default(dbgenerated("uuidv7()"))
  createdAt              DateTime           @default(now()) @db.Timestamptz(3)
  modifiedAt             DateTime           @updatedAt @db.Timestamptz(3)
  name                   String
  description            Json?
  active                 Boolean            @default(true)
  imageID                String?
  image                  Image?             @relation(fields: [imageID], references: [id], onDelete: SetNull)
  memberPlanId           String             @unique
  memberPlan             MemberPlan         @relation(fields: [memberPlanId], references: [id], onDelete: Cascade)
  periodicity            PaymentPeriodicity
  redemptionWindowMonths Int?
  price                  Int
  allowDiscountCodes     Boolean            @default(false)
  autoRenew              Boolean            @default(false)
  renewalPaymentMethodId String?
  renewalPaymentMethod   PaymentMethod?     @relation("GiftCodeOfferRenewalPaymentMethod", fields: [renewalPaymentMethodId], references: [id], onDelete: SetNull)
  paymentMethods         PaymentMethod[]
  giftCodes              GiftCode[]
  purchaseMailTemplateId   String?
  purchaseMailTemplate     MailTemplate? @relation("GiftCodeOfferPurchaseMail", fields: [purchaseMailTemplateId], references: [id], onDelete: Restrict)
  redemptionMailTemplateId String?
  redemptionMailTemplate   MailTemplate? @relation("GiftCodeOfferRedemptionMail", fields: [redemptionMailTemplateId], references: [id], onDelete: Restrict)
  successPageId            String?
  successPage              Page?         @relation("GiftCodeOfferSuccessPage", fields: [successPageId], references: [id], onDelete: SetNull)
  failPageId               String?
  failPage                 Page?         @relation("GiftCodeOfferFailPage", fields: [failPageId], references: [id], onDelete: SetNull)
  @@map("gift-codes.offers")
}
```

`price` is what the buyer pays, in cents of the plan's currency, and must be
above 0. It may be lower or higher than the plan's own price for that
periodicity ([D40](decisions.md#d40-offers-store-their-own-price)). It only changes the purchase: the subscription a code
starts or pays is still billed at the plan's price
(`amountTarget ?? amountMin`, see
[D18](decisions.md#d18-price-is-amounttarget-falling-back-to-amountmin)).
`redemptionWindowMonths` null means the code never expires.

`memberPlanId` is unique: a member plan has at most one gift offer
([D29](decisions.md#d29-one-gift-offer-per-member-plan)). Create and update
check it first and also map a P2002 from a concurrent write to the same
BadRequest ("This member plan already has a gift offer.").

`paymentMethods` is an implicit many-to-many (back-relation
`PaymentMethod.giftCodeOffers`): the editor picks the methods per offer. Only
methods that are active, not retired and run by a provider with
`supportsStandaloneInvoices` are accepted on create and update, and the
`paymentMethods` field resolver filters the same way at read time.

`allowDiscountCodes` true lets the buyer enter a discount code of the offer's
member plan at purchase
([D30](decisions.md#d30-discount-codes-on-gift-purchases-opt-in-per-offer)).
The discount lowers the gift's `InvoiceItem.amount`, and the item's existing
`discountCodeId` points at the code, as on a discounted subscription invoice.
Nothing about the discount is stored on `GiftCode`.

`autoRenew` and `renewalPaymentMethodId` say how the subscription that a code
starts renews ([D35](decisions.md#d35-gift-offers-decide-how-the-redeemed-subscription-renews)).
Create and update enforce: `autoRenew` needs a renewal method, no `autoRenew`
means no renewal method, a member plan with `extendable` false cannot renew,
and the method must be listed in one of the plan's `availablePaymentMethods`
rows for the offer's periodicity, be active and not belong to a retired
provider. Unlike `paymentMethods`, the renewal method does not need standalone
invoice support, because renewals are ordinary subscription invoices. There
is no CHECK pairing the two columns: deleting the method sets
`renewalPaymentMethodId` to null and must not fail, and the next save of the
offer then asks for a new method.

`orderMailTemplateId`, `purchaseMailTemplateId` and `redemptionMailTemplateId` choose the mails
([D46](decisions.md#d46-offers-choose-the-gift-code-mails)); null sends
none. The delete rule is `Restrict`, and `deleteMailTemplate` refuses first
with "This template is still assigned to a gift code offer", as it does for
subscription flows and system mails.

`successPageId` and `failPageId` are where the website sends the buyer after
paying, like a member plan's pages; null falls back to `/profile`. Deleting
the page clears them.

## GiftCode (`gift-codes`)

One row per sold line, or per code an admin created without a purchase
([D34](decisions.md#d34-admins-can-create-codes-without-a-purchase)). It holds
the order, the entitlement and the code.

```prisma
model GiftCode {
  id                     String                      @id @default(dbgenerated("uuidv7()"))
  createdAt              DateTime                    @default(now()) @db.Timestamptz(3)
  modifiedAt             DateTime                    @updatedAt @db.Timestamptz(3)
  code                   String                      @unique
  offerId                String
  offer                  GiftCodeOffer               @relation(fields: [offerId], references: [id], onDelete: Restrict)
  memberPlanId           String
  memberPlan             MemberPlan                  @relation(fields: [memberPlanId], references: [id], onDelete: Restrict)
  periodicity            PaymentPeriodicity
  redemptionWindowMonths Int?
  autoRenew              Boolean                     @default(false)
  renewalPaymentMethodId String?
  renewalPaymentMethod   PaymentMethod?              @relation("GiftCodeRenewalPaymentMethod", fields: [renewalPaymentMethodId], references: [id], onDelete: SetNull)
  invoiceItemId          String?                     @unique
  invoiceItem            InvoiceItem?                @relation(fields: [invoiceItemId], references: [id], onDelete: Restrict)
  buyerId                String?
  buyer                  User?                       @relation("GiftCodeBuyer", fields: [buyerId], references: [id], onDelete: SetNull)
  createdByUserId        String?
  createdBy              User?                       @relation("GiftCodeCreator", fields: [createdByUserId], references: [id], onDelete: SetNull)
  recipientName          String?
  issuedAt               DateTime?                   @db.Timestamptz(3)
  expiresAt              DateTime?                   @db.Timestamptz(3)
  canceledAt             DateTime?                   @db.Timestamptz(3)
  cancellationReason     GiftCodeCancellationReason?
  canceledByUserId       String?
  redeemedAt             DateTime?                   @db.Timestamptz(3)
  redeemedByUserId       String?
  redeemedBy             User?                       @relation("GiftCodeRedeemer", fields: [redeemedByUserId], references: [id], onDelete: SetNull)
  redeemedSubscriptionId String?
  redeemedSubscription   Subscription?               @relation(fields: [redeemedSubscriptionId], references: [id], onDelete: SetNull)
  redeemedInvoiceId      String?                     @unique
  redeemedInvoice        Invoice?                    @relation(fields: [redeemedInvoiceId], references: [id], onDelete: SetNull)
  @@index([buyerId])
  @@index([offerId])
  @@index([memberPlanId])
  @@index([issuedAt])
  @@index([redeemedSubscriptionId])
  @@map("gift-codes")
}
```

`memberPlanId`, `periodicity`, `redemptionWindowMonths`, `autoRenew` and
`renewalPaymentMethodId` are copied from the offer at purchase and when an
admin creates codes. Editing the offer later never changes a sold code.
Amount and currency are not stored; the API reads them from the purchase line
(`InvoiceItem.amount × quantity`) and `Invoice.currency` through
`GiftCodePurchaseDataloader`.

`canceledByUserId` is a plain string with no FK, like
`Invoice.manuallySetAsPaidByUserId`.

A code an admin created has no `invoiceItemId`, no `buyerId` and no invoice.
It is issued at creation, and `createdByUserId` names the admin. Its
`amount`, `currency`, `invoiceId` and `paid` resolve to null. `recipientName`
is nullable for these codes only: a purchase still requires one, and an admin
code stores an empty or blank name as null, never as `""`.

## Why each delete rule and unique

| Column | Rule | Reason |
| --- | --- | --- |
| `GiftCode.code` | `@unique` | Codes are looked up by value at redemption. A collision during generation raises P2002 and checkout retries the whole transaction. |
| `GiftCode.invoiceItemId` | `@unique`, `Restrict`, nullable | Null for a code an admin created. One code per sold line, so a retried webhook cannot create a second code. The line cannot be deleted while a code points at it. `InvoiceItem.invoiceId` is `SetNull`, so `deleteInvoice` and `updateInvoice` refuse invoices with `sellableKind` set in application code; otherwise the Restrict would surface as a raw P2003. |
| `GiftCode.offerId` | `Restrict` | An offer with codes, sold or created by an admin, cannot be deleted. `deleteOffer` turns this into "This offer has gift codes. Deactivate it instead." |
| `GiftCode.memberPlanId` | `Restrict` | Any sold code blocks deleting its plan, including canceled and expired codes. `deleteMemberPlan` maps the P2003 to a generic BadRequest so `member-plan` does not import `gift-code`. Stricter than the spec, see [D22](decisions.md#d22-any-sold-code-blocks-member-plan-deletion). |
| `GiftCodeOffer.memberPlanId` | `Cascade` | Offers that never sold anything do not block plan deletion. |
| `GiftCodeOffer.imageID` | `SetNull` | Deleting an image only removes it from the offer. |
| `GiftCode.buyerId` | `SetNull` | Deleting the buyer neither blocks nor destroys a paid code. The code keeps no copy of the address; the email comes from `buyer.email` while the user exists. |
| `Invoice.userID` | `SetNull` | Same reasoning for the order. The buyer's ownership checks then fail, which is correct for a deleted user. |
| `GiftCode.createdByUserId` | `SetNull` | Deleting the admin keeps the codes they created. |
| `GiftCode.redeemedByUserId` | `SetNull` | Who used the code. |
| `GiftCode.redeemedSubscriptionId` | `SetNull`, indexed, not unique | The subscription the code paid, extended or started. Several codes can pay invoices of the same subscription over the years ([D38](decisions.md#d38-one-redeem-endpoint)). |
| `GiftCode.redeemedInvoiceId` | `@unique`, `SetNull` | The subscription invoice the code paid. Unique, so two codes cannot pay the same invoice. |

## CHECK constraints

Appended by hand to the migration:

```sql
ALTER TABLE "gift-codes.offers" ADD CONSTRAINT "gift-codes.offers_redemptionWindowMonths_check" CHECK ("redemptionWindowMonths" IS NULL OR "redemptionWindowMonths" > 0);
ALTER TABLE "gift-codes" ADD CONSTRAINT "gift-codes_redemptionWindowMonths_check" CHECK ("redemptionWindowMonths" IS NULL OR "redemptionWindowMonths" > 0);
ALTER TABLE "gift-codes" ADD CONSTRAINT "gift-codes_code_format_check" CHECK ("code" ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$');
ALTER TABLE "gift-codes" ADD CONSTRAINT "gift-codes_redeemed_requires_issued_check" CHECK ("redeemedAt" IS NULL OR "issuedAt" IS NOT NULL);
ALTER TABLE "gift-codes" ADD CONSTRAINT "gift-codes_redeemed_invoice_requires_redeemed_check" CHECK ("redeemedInvoiceId" IS NULL OR "redeemedAt" IS NOT NULL);
ALTER TABLE "gift-codes" ADD CONSTRAINT "gift-codes_admin_code_issued_check" CHECK ("invoiceItemId" IS NOT NULL OR "issuedAt" IS NOT NULL);
ALTER TABLE "gift-codes" ADD CONSTRAINT "gift-codes_cancel_reason_check" CHECK (("canceledAt" IS NULL) = ("cancellationReason" IS NULL));
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_subscription_or_sellable_check" CHECK ("subscriptionID" IS NULL OR "sellableKind" IS NULL);
```

## Status is derived

`GiftCodeStatus` is never stored, so nothing has to run when a code expires.
`deriveGiftCodeStatus` in `gift-code-status.ts` checks in this order, first
match wins:

| Status | Condition |
| --- | --- |
| `canceled` | `canceledAt` set |
| `redeemed` | `redeemedAt` set |
| `ordered` | `issuedAt` null |
| `expired` | `expiresAt <= now` |
| `issued` | everything else |

`giftCodeStatusWhere(status, now)` builds the matching Prisma filter for list
queries:

| Status | `where` |
| --- | --- |
| `ordered` | `{issuedAt: null, canceledAt: null}` |
| `issued` | `{issuedAt: {not: null}, canceledAt: null, redeemedAt: null, OR: [{expiresAt: null}, {expiresAt: {gt: now}}]}` |
| `redeemed` | `{redeemedAt: {not: null}, canceledAt: null}` |
| `canceled` | `{canceledAt: {not: null}}` |
| `expired` | `{issuedAt: {not: null}, canceledAt: null, redeemedAt: null, expiresAt: {lte: now}}` |

The spec's German labels map as bestellt = `ordered`, ausgestellt = `issued`,
eingelöst = `redeemed`, storniert = `canceled`, abgelaufen = `expired`.

## How the timestamps are written

- `issuedAt`, `expiresAt`: `GiftCodeService.issueForInvoiceItem` sets them in
  one transaction, `where {invoiceItemId, issuedAt: null, canceledAt: null}`.
  `issuedAt` is the invoice's `paidAt`. `expiresAt` is `paidAt` plus the
  window, or null. A purchased code is created unissued and the paid invoice
  issues it, unless the offer has `issueBeforePayment`; then `attach` issues
  it at the order ([D47](decisions.md#d47-offers-may-issue-and-redeem-codes-before-payment)).
- `canceledAt`, `cancellationReason`: `cancelForInvoiceItem` (chargeback,
  invoice canceled) `where {invoiceItemId, canceledAt: null}`, or `cancel`
  (manual) `where {id, canceledAt: null, redeemedAt: null}`, which also
  records `canceledByUserId`.

All of these are conditional, so running them twice changes nothing.

## The code

`gift-code-generator.ts`:

- `GIFT_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'`, 31 characters. It
  leaves out `0`, `O`, `1`, `I` and `L`, which people confuse when reading a
  printed code aloud or typing it.
- `generateGiftCode(random = crypto.randomInt)` returns 12 characters, about
  59 bits. The random source is injectable for tests.
- `formatGiftCode(c)` returns `XXXX-XXXX-XXXX`, for example `A7KD-2M9P-XQ4R`.
- `normalizeGiftCode(input)` uppercases, strips whitespace and `-`, and
  returns null unless the result is exactly 12 alphabet characters.

The database stores only the canonical 12 characters, enforced by
`gift-codes_code_format_check`. Display formatting happens in the
`GiftCode.code` resolver. Search in the editor list normalizes the input and
matches the code exactly.

Codes are stored in plain text, so database dumps and logs that include this
table are sensitive.

## Redemption

`redeemGiftCode` ([D38](decisions.md#d38-one-redeem-endpoint)) needed no
migration. It claims the code with
`giftCode.updateMany({where: {id, issuedAt: {not: null}, canceledAt: null, redeemedAt: null, OR: [{expiresAt: null}, {expiresAt: {gt: now}}]}, data: {redeemedAt, redeemedByUserId, redeemedSubscriptionId, redeemedInvoiceId}})`,
whichever of its three actions it takes:

- `paidInvoice`: the subscription that already existed and its open invoice.
- `extendedSubscription`: that subscription and the next period's invoice
  created for the code.
- `createdSubscription`: the new subscription and its first invoice.

So `redeemedSubscriptionId` and `redeemedInvoiceId` are always set together
on a redeemed code, and the editor list can link every redeemed code to the
invoice it paid.

- `gift-codes_redeemed_requires_issued_check` makes redeeming a code that was
  never issued impossible at the database level. A purchased code is issued
  only once its invoice is paid, so it cannot be redeemed before that.
- A chargeback of the gift purchase after redemption cancels the code
  (`cancelForInvoiceItem` logs a warning for a redeemed code). The invoice
  it paid stays paid, and the subscription is not deactivated.

## Seed

`apps/api-example/prisma/seed.ts` upserts one demo `GiftCodeOffer` with a
fixed id on the `test-abo-chf` plan, yearly, priced at 120.00 CHF (the
plan's yearly price), with a 12-month window, after
`seedMemberPlans`.
