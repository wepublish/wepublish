---
paths:
  - "libs/payment/**"
  - "libs/membership/**"
  - "libs/member-plan/**"
  - "libs/user-subscription/**"
---

# Payment Provider

- Stripe
- Mollie
- Payrexx
- Bexio — no charge, an invoice. `createRemoteInvoice` (nightly job, the
  `INVOICE_CREATION` day) creates the `kb_invoice` and has Bexio email it with
  the pdf, or — for a reader in letter mode with a Swiss address
  (`channel: letter`) — issues it (`bexio_markInvoiceAsOpen`) and hands the pdf
  back to print after the invoice-creation letter. The Bexio invoice id is kept
  as a `Payment` (`intentID`) so `checkStateOfOpenInvoices` polls it and
  `cancelRemoteSubscription` can cancel it; `renderRemoteInvoice` fetches the
  pdf again by that payment. Once Bexio created the invoice, a failed issue /
  pdf / send is returned as `deliveryError`, never thrown — a retry would
  create a second invoice. Keep `offSessionPayments` **off** for Bexio: with it
  on, the due date runs `createIntent` → a second Bexio invoice plus a
  RENEWAL_FAILED mail. The `bexio` library has no timeout of its own: `getBexioGateway`
  wraps every call with `withRequestTimeout` (60 s, `bexio-timeout.ts`), so
  bexio not answering fails that invoice (created again the next night)
  instead of stalling the run. The provider's `BexioBreaker` (all library
  calls plus the direct `fetch`es) then fails every bexio call at once with
  `BexioUnavailableError` for 5 min, so an outage costs one timeout, not
  one per subscription.
  **we.publish delivers (opt-in):** `bexio_invoiceMailByWePublish` makes
  `deliversInvoiceItself()` false, so renewal invoices are issued + rendered
  for every reader and the pdf goes out with the invoice-creation flow mail
  (`MailControllerConfig.attachment`, every mail provider) or letter. Checkout
  invoices (`createIntent`) are still emailed by Bexio. No pdf → nothing is
  sent and a `deferred` mail-log entry is written; `postMissingInvoiceDeliveries`
  mails readers with only deferred/rejected entries (≤3 refusals), which is
  what keeps checkout invoices (no entry) out. Bexio then shows no email
  history for the invoice.
  **«Sent» in Bexio:** once a mail or letter carrying the pdf was handed to
  the mail provider / print vendor, `InvoiceDeliveryService.sendFlowMail`
  calls `markRemoteInvoiceSent` (Bexio: `POST kb_invoice/{id}/mark_as_sent`,
  nothing is emailed). A deferred or refused delivery stays unsent; a failing
  call is logged, never thrown. The API does not return the mark.
  **Contact sync (opt-in):** `SettingPaymentProvider.bexio_contactSync` has
  `BexioContactSyncService` (`libs/payment/api/.../bexio/`, a `runNight`
  step before the Mailchimp sync) push reader data to bexio every night:
  readers with a stored contact (`PaymentProviderCustomer.customerID`) whose
  `User`/`UserAddress.modifiedAt` is newer than `PaymentProviderCustomer.syncedAt`,
  and readers on a bexio payment method without a contact (found by email or
  created). `bexioContactFields` is the one mapping (name/company, email,
  street, number, address line 2, postcode, city, country) used by the sync
  and by the invoice-time `createOrUpdateContact`; it is sent with bexio's
  partial edit, so groups, phone and the rest of the contact are untouched.
  `country_id` comes from `BexioCountries` (`GET /2.0/country`, cached a day):
  by `iso_3166_alpha2` via `normalizeCountry` from `@wepublish/utils/api`, else
  by bexio's own country name, else the configured one. bexio's `name_short`
  is its own abbreviation («D», «USA»), not an iso code. A stored id bexio answers 404 for is skipped, never recreated;
  a 429 or 401 ends the night's run. The run's time and first error land in
  `bexio_contactSyncAt` / `bexio_contactSyncError`, shown as a status alert
  under the switch in the editor's bexio form; `syncAll` also returns the
  counts for the night's job log (see below).

  **Night job log:** every step of the night, the job's own
  (`CORE_STEP_KEYS` in `periodic-job.service.ts`) and the `runNight` syncs
  after it, writes a `PeriodicJobStep` row (status ok / warning / error /
  skipped, counts, error) on the newest `PeriodicJob`. The editor lists them
  under the job; a warning or error on the newest night raises the job item
  in the dashboard's Mitteilungen. A new `runNight` step needs a key in
  `periodicJobsLog.steps.*` (and its count names in `periodicJobsLog.counts.*`)
  in the editor locales.
  **Template abroad:** `bexio_invoiceTemplateAbroad` (optional) takes the
  place of the new and the renewal template when the bexio contact's
  `country_id` is not `bexio_countryId` (`invoiceTemplate`,
  `bexio-invoice-template.ts`): the contact's country decides, because it is
  what bexio prints; a contact without one keeps the usual template.
  **Test mailbox (test instances only):** a bexio company in its trial only
  emails its own sender address. `bexio_testMailbox` sends invoice mails to
  recipients on the mailbox's domain to the mailbox instead
  (`invoiceMailRecipient`); the contact keeps the reader's address. Ignored,
  refused on save and hidden in the editor unless `APP_ENVIRONMENT` is set and
  not `production` (`isTestEnvironment`, `libs/utils/api`).
  **Invoice footer:** the provider sets the closing itself, signed with the
  name of bexio user `bexio_userId` (`GET /3.0/users/{id}`, cached a day).
  Left out, bexio's default footer names the API token's owner instead. If
  the name can't be read, the invoice goes out with that default.
  - The print export (`libs/print-issue/api`, feature `print-export`, editor
    «Druckausgaben» in the left nav after «Banner») reads `kb_invoice` and `contact` **read-only** with
    this provider's API key (`BexioPrintSourceService`; the key needs
    `kb_invoice_show` and `contact_show`). Without a bexio provider that has a
    key, a run lists we.publish members only and says so in its summary.
    What it lists is set per medium in the setting `printBexioKinds`
    (`BexioKind.refersTo` in `bexio/parse.ts`): `period` and `issue` read the
    wording of links, titles and positions; `group` / `groupInvoice` take the
    kind's word as the name of the payers' bexio contact group
    (`/2.0/contact_group`) and list every contact linked to such a payer —
    `group` without any invoice (stored with `bexioInvoiceId` null, excluded
    from a Nachlieferung by `link:<contactId>`), `groupInvoice` only while the
    payer has an invoice of the last 12 months up to the ship day billing more
    than single copies.

- Simulated (`simulated` type) — no external service: `createIntent` sends the
  customer to a checkout page served by the API at
  `/payment-webhooks/<providerId>`, where Pay / Decline / Cancel post back
  through the normal webhook path. With `offSessionPayments`, renewals are
  charged straight away — or declined when "Decline renewals"
  (`simulated_declineRenewals`) is ticked, to test failed recurring payments.
  Guarded by `isSimulatedPaymentAllowed()` (`@wepublish/utils/api`): only when
  `APP_ENVIRONMENT` is set and not `production` (unset counts as production —
  `NODE_ENV` is `production` on review too). Otherwise the API refuses to
  create it and skips existing rows when loading providers; the editor hides it.

### Changing a subscription's payment method

`changeSubscriptionPaymentMethod` (`PaymentMethodChangeService`,
`libs/membership/api/src/lib/payment-method-change/`) records a
`SubscriptionPaymentMethodChange`. The subscription keeps its `paymentMethodID`
until the change completes, which happens in one of three ways:

- **`invoicePayment`**, when the subscription has an open invoice. The invoice is
  paid with the new method through a normal `Payment`. The change completes
  in the `InvoicePaidNotifier` listener, but only if that payment is the one
  that paid the invoice.
- **`authorization`**, for an off-session provider. A provider that cannot
  authorize is rejected. Each provider authorizes without charging:
  - Stripe uses a SetupIntent. Its webhook must also send
    `setup_intent.succeeded` and `setup_intent.setup_failed`.
  - Mollie places a CHF 0.01 `sequenceType: first` hold with
    `captureMode: manual`, then calls `release-authorization` on it.
  - Payrexx tokenizes 0.01 with `chargeOnAuthorization: false`. The
    `referenceId` is `pmc_<changeID>`. Nothing is released, because the
    authorized transaction is the token.
- **`immediate`**, for any other payment method.

The subscription's current method is accepted too, when its provider charges
renewals automatically: the reader then authorizes it anew (a new card or TWINT
account) and the new token replaces the old one. `PublicSubscription.canRenewPaymentMethod`
tells the website when to offer that.

Authorization outcomes arrive through `WebhookResponse.authorizationStates` and
`PaymentAuthorizationNotifier`. The website also calls
`checkSubscriptionPaymentMethodChange` when the reader returns.

While a change is pending:

- `findUnpaidDueInvoices` skips its subscription's invoices.
- `canExtend` is false.

The periodic job expires pending changes after
`PAYMENT_METHOD_CHANGE_EXPIRY_DAYS`.
