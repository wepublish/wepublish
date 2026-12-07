# External services

## Payment Provider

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
  `country_id` comes from `BexioCountries` (`GET /2.0/country`, cached a day,
  `normalizeCountry` from `@wepublish/utils/api`), the configured one as
  fallback. A stored id bexio answers 404 for is skipped, never recreated;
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

## Email Provider

- Mailgun
- SMTP — Mailpit locally (`localhost:1025`); on review an Ethereal account
  (`smtp.ethereal.email`), which keeps every relayed mail and delivers none.
  The E2E suite reads that account over IMAP (`e2e/README.md`, Review instances)
- Mailchimp — the newsletter editor (`libs/newsletter`, behind the
  `newsletter-editor` feature, `WEP_FEATURES=newsletter-editor` locally) pushes
  drafts, never sends, through the Marketing API key and list of the sync-provider integration
- Brevo (`brevo-mail-provider.ts`, plain `fetch` against api.brevo.com; mail
  log id in the `X-Mailin-custom` header; the webhook URL in Brevo carries
  `?key=<webhookEndpointSecret>` since Brevo signs nothing; blocked contacts
  are its suppression list, the events endpoint its poll)

Mail, challenge (captcha) and Mailchimp sync run with exactly one provider
each: the runtime uses the first non-deleted row. Their `create*Setting`
mutations only succeed while none exists (the editor then shows «Einrichten»),
and there is no delete mutation, so a medium never ends up without one. Change
type or credentials on the existing row instead.

### Email quality evidence (what providers tell us about addresses)

Everything lands in `email_quality_events` through `EMAIL_QUALITY_RECORDER`
(`EmailQualityService`, `libs/membership/api/.../email-quality/`), deduped on
`providerEventId`; the level in `user_email_quality` is recomputed on record
and nightly. Sources today:

- Transactional mail provider (one per installation): send-time refusal
  (Mandrill only), webhook (Mandrill, Mailgun, Brevo; `mail.webhook.ts`),
  nightly poll of open mail logs (`MailLogSyncService`; Mandrill
  `messages/info`, Mailgun events API by the Message-Id kept from the send
  answer, Brevo `smtp/statistics/events`). SMTP, Slack and Log report nothing.
- Provider suppression lists, nightly after the mail log poll and on the
  refresh button (`SuppressionSyncService` → `provider.listSuppressions()`):
  Mandrill's rejects denylist (expired entries included), Mailgun's bounces,
  complaints and unsubscribes of the sending domain, Brevo's blocked
  contacts (every reason code blocks transactional mail). Account-wide, so they
  cover mails sent outside We.Publish. A Mailgun unsubscribe from a tag is
  `optedOut`; domain-wide (`*`) it is `unsubscribed`. Entries already stored
  (by `providerEventId`) are skipped so nobody is re-evaluated for nothing.
- Mailchimp audience, inside the nightly Mailchimp sync (never on a dry run):
  `cleaned` members → `hardBounce`, `unsubscribed` → `optedOut`
  (`mailchimp-audience-evidence.ts`), and the clickers of the last 7 days of
  campaigns → `clicked`, dated by the campaign's send time
  (`mailchimp-campaign-clicks.ts`). These reach every user with that address.
- Mailchimp audience webhook, `POST /audience-webhooks/mailchimp/:configId?key=…`
  (`mailchimp-audience-webhook.ts`, membership lib): `cleaned` → hardBounce
  (reason `abuse` → spamComplaint), `unsubscribe` → optedOut (`abuse` →
  spamComplaint), `upemail` only logged. Mailchimp signs nothing, so the URL
  carries a secret stored encrypted on the sync provider row
  (`mailchimp_webhookSecret`); the api registers the webhook itself
  (`registerMailchimpAudienceWebhook`, needs `HOST_URL`, button in the sync
  integration), keeps `mailchimp_webhookId` and adopts one Mailchimp already
  has. Mailchimp documents no retry, so the nightly audience pull stays the
  fallback and the controller answers 200 to anything but a bad key.
- `optedOut` is not in the evaluator's `DEAD_TYPES`: leaving a newsletter does
  not make an inbox dead. `unsubscribed` stays dead, because Mandrill and
  Mailgun refuse every further mail to such an address.

Observability: `SettingMailProvider.lastWebhookAt` (every verified webhook
call), `lastPollAt` / `lastPollError` (every poll), shown on the mail
integration; query `emailEvidence` (`CanGetMailLogs`) sums events per source and
the editor warns on the communication tool and the delivery channel page when
no provider evidence arrived for `emailQualityEvidenceWarnAfterDays` (14).

## PDF Renderer

Everything letter-related ships dark behind the `paper-letters` feature
(`libs/features`): the letter provider and pdf renderer integrations, letter
layouts, `letterChannelAvailable` / letter previews, and the letter channel of
the communication tool (`MailSendJobService.assertChannelAllowed`). The editor
asks `letterChannelAvailable` only through `useLetterChannel()`
(`libs/membership/editor/.../use-letter-channel.ts`), which skips the query while
the feature is off — the api refuses it then. Locally: `WEP_FEATURES=paper-letters`.

Renders letters to pdf. One `settings.pdfrenderer` row; editors switch by its
`type` (which clears the other type's credentials).

### Letters instead of mails per user (`paper-letter-flow`)

Automated subscription mails can reach a user as a printed letter. The pieces:

- `UserDeliveryPreference` (`user_delivery_preferences`): per user `channel`
  mail|letter, `origin` manual|suggestion, reason, who/when. No row = mail.
  Service `libs/membership/api/src/lib/delivery-mode/`, permission
  `CanManageUserDeliveryMode`, resolver gated by both letter features.
- A template is written per channel: `MailTemplate` is the group,
  `MailTemplateVariant` (`mail_templates.variants`, unique per template +
  `MailChannel`) holds subject, body and — letter only — layout and appendix.
  Sends read the variant of their channel (`requireTemplateVariant`); the
  content columns left on `mail_templates` are dead until a follow-up
  migration drops them. Routing, not fan-out: a letter reader whose template
  has no letter variant gets the email. A flow or system mail needs a mail
  variant; letter-only templates are for manual sends. Removing a variant is
  `deleteMailTemplateVariant` — `updateMailTemplate` never drops one. A
  letter variant with `sameAsMail` keeps no subject/body: `findTemplateVariant`
  hands back the mail variant's on the letter's layout and appendix, so read
  variants through it, never the row. The editor gives a new template such a
  letter by default. The template table sorts, filters and pages in the
  browser (`template-table.ts`) over `MailTemplateList`; its extra row fields
  (`letterLayoutName`, `letterAppendixName`, `memberPlans`,
  `attachmentNames`) are batched and
  stay out of `TinyMailTemplate`, which every picker loads. Flow events and
  system mails pick their template in a drawer with the same table
  (`MailTemplateField` → `SelectMailTemplatePanel`, columns and filters shared
  through `template-columns.tsx`), pre-filtered by `purposeOfEvent`.
- `SubscriptionInterval.sendAsLetter`: only events switched on in the flow
  editor («Auch per Brief») print; user-flow mails (login, password, email
  change) never do. The three senders (periodic job, legacy `member-context`,
  renewal success) pass it as `asLetter` into `MailController`.
- `MailController.sendMail` (`libs/mail/api`) branches before mailing through
  `resolveLetterRecipient()`: `asLetter`, the user prefers letters, the
  `LETTER_SENDER` is configured, the reloaded address is usable — and Swiss
  when the letter carries a payment slip (`withPaymentSlip`); anything missing
  means mail. A caller that had to decide earlier hands the result in as
  `letterRecipient` (`null` = mail) and a pdf to print after the template as
  `letterAttachment`. The letter is logged under the same
  `mailIdentifier`/`type` as a mail would be, so retried runs skip it. A failed
  print throws `LetterDeliveryError`; the periodic job steps over it.
  A provider that fails for a moment (no answer, HTTP 429/5xx, SMTP 4xx)
  throws `MailProviderTransientError`. With `retryTransient` set (only the
  nightly run's `sendFlowMail`), `MailContext.sendComposedMail` tries again
  after 5, 15 and 45 s before the error reaches the caller, and any other
  provider error ends the run, so one hiccup does not leave every remaining
  renewal to the next night. Mails someone waits for (login link, password
  reset, editor renewals) send once: the retries outlast a request.
- Invoice letters: the periodic job resolves the channel *before* it asks the
  payment provider (`createRemoteInvoice({ channel })`), keeps the provider's
  invoice as a `Payment`, and prints the returned pdf after the
  `INVOICE_CREATION` letter. A provider that could not create its invoice makes
  the job hard-delete the we.publish invoice with its period, items and payment
  so the next run tries again (cancelling would not, see gotchas), and the
  night goes on: the `invoiceCreation` step of the job log counts
  `created`/`failed` and turns `warning` with the first provider error, so a
  provider refusing every invoice no longer reads «OK». A reader in
  letter mode whose pdf the provider could not render gets no cover letter
  that night. The sweep `postMissingInvoiceLetters` (after invoice creation)
  posts the invoice letter for every
  open invoice of a reader in letter mode that has no non-rejected letter log
  for the template since the invoice was created — refused letters, a missing
  pdf, or a reader moved to letters after the invoice was emailed — with the
  pdf fetched again through `renderRemoteInvoice`; at most 3 attempts, nothing
  when there was never a letter and there is no pdf to print, and another
  night when the provider cannot render it. All of this lives in
  `InvoiceDeliveryService` (`libs/membership/api/src/lib/periodic-job/`),
  which the nightly job and the editor share.
- Editor renew and reactivate (`renewSubscription`, `reactivateSubscription`)
  create the we.publish invoice only, as before — unless the feature
  `editor-renewal-provider-invoice` is on for the medium: then
  `InvoiceDeliveryService.deliverRenewal` does what the nightly job does
  (provider invoice, payment, invoice-creation mail or letter), and a provider
  that could not create its invoice fails the editor action with nothing left
  behind, so the editor can retry.
- `LETTER_SENDER` is a `GatedLetterSender` from `LettersModule`
  (`libs/letter/api`): `isConfigured()` = `paper-letters` && `paper-letter-flow`
  && letter integration configured. The feature keys live only there and in
  the resolvers/editor gates.
- Print options for unattended sends come from `SettingLetterProvider.default*`
  (editor → Integrations → Briefversand), over `DEFAULT_PRINT`
  (`letter-print-defaults.ts`).
- Nothing switches on its own: the nightly `DeliverySuggestionService`
  (after email quality) rebuilds `user_delivery_suggestions` — dead or
  placeholder address with a usable postal address → `toLetter`;
  suggestion-made letter users that became `active` → `toMail`; manual
  decisions are never suggested again, in either direction. A suggestion is
  answered with `confirmDeliverySuggestion` (re-validated; a stale one is
  dropped and refused) or `keepDeliverySuggestion`, which stores the user's
  current channel as a manual decision with reason `kept` — that is what makes
  «Beibehalten» survive the nightly recompute without a column of its own.
  `deliverySuggestions` and `confirmAllDeliverySuggestions` take the same
  `DeliverySuggestionFilter` (`suggestionFilterWhere`), so «apply all» only
  touches what the filtered card lists. Its reason is not the stored
  `reason` but `suggestionReasonOf`: `placeholderEmail`, else the evidence
  type before the `:` in `UserEmailQuality.reason` (`hardBounce`, `login`…),
  else `none`; `deliverySuggestionReasons` counts them per kind.
- Editor: one area, «Zustellkanal», at `/deliverychannel/:view`
  (`libs/membership/editor/src/lib/delivery-mode/delivery-channel-page.tsx`,
  `/deliverysuggestions` redirects). Views: `overview` (default; counts per
  channel from `deliveryChannelCounts`, the people of one channel from
  `usersByDeliveryChannel`, open suggestions, how many flow events print),
  `suggestions` (a card per move, Übernehmen / Beibehalten), `assign` (a
  three-step wizard over the send tool's `AudienceFilter`; the send page hands
  its audience over through `location.state`), `history`. The user page card
  switches one person and answers their `userDeliverySuggestion`. Reads need
  `CanGetUsers` (`CanGetUser` per user), writes `CanManageUserDeliveryMode`.
  Everything the editor knows about a channel (label, icon, default, needs a
  postal address, which move a suggestion kind is) sits in `channels.ts`; the
  api still speaks `toLetter|toMail`.
- Every audience switch is recorded in `DeliveryModeBulkChange`
  (`user_delivery_bulk_changes`: channel, the `MailAudienceInput` as JSON,
  counts, who, when; query `deliveryModeBulkChanges(channel?)`), because the
  preference rows only keep their last change. The history view lists them
  with the filter read back as phrases (`describeAudience`, names through
  `useAudienceLookups`, shared with the wizard's review step).
- `MailAudienceInput.mailHistory` filters any base by the mail log:
  `{ match: all|any, conditions: [{ mailTemplateId, negate, states?, channel?, from?, to?, rolling?, minCount?, scope?, onlyOpenInvoice? }] }`.
  Built in `mail-send-recipient.service.ts` as `mailSent: { some | none }`
  on the user (`none` for «not sent», never `NOT`, so people without any mail
  stay in), ANDed with the email segments through `buildUserLevelWhere`.
  One condition with `scope: subscription` moves the whole history onto the
  subscription (`mailLogs: { some | none }`, person conditions through
  `user`) for the two subscription bases.
  `minCount > 1` cannot be a relation filter: `resolveCounts` asks
  `mailLog.groupBy` who qualifies and the condition becomes `id: { in }`.
  It runs inside `buildUserLevelWhere`, which every path calls first.
- Rolling ranges (`MailRollingRange { kind: lastDays|olderThanDays|nextDays, days }`:
  `startsAtRolling`, `endsAtRolling`, a condition's `rolling`) take the place
  of their fixed dates and are read against now (`rolling-dates.ts`).
  `createJob` and `setForAudience` store `freezeRollingDates(audience)`, so
  job and bulk-change snapshots only ever hold fixed dates.
- Saved filters (`SavedAudienceFilter`, table `mail.audience_filters`: unique
  name, description, the `MailAudienceInput` as JSON with rolling dates kept
  rolling; `savedAudienceFilters`, `create|update|deleteSavedAudienceFilter`)
  are shared by `/mailsend` and `/deliverychannel/assign`. Either
  `CanSendMailTemplates` or `CanManageUserDeliveryMode` suffices, checked in
  the resolver because `@Permissions(a, b)` requires both. The editor reads a
  stored filter back with `fromAudienceInput` (`audience-state.ts`), the
  reverse of `toAudienceInput`: a new filter field needs both directions, and
  a removed field or enum value breaks stored filters like it breaks job
  snapshots.
- `MailLog.subscriptionId` / `invoiceId` say what a mail was about. The sender
  passes them explicitly (`MailControllerConfig`, `LetterLogDetails`); never
  derive them from `optionalData`, whose keys differ per template context. A
  new flow mail that omits them is invisible to `scope` and `onlyOpenInvoice`.
- **Legacy subscriptions** (feature `legacy-subscriptions`): `importSubscription`
  stamps `Subscription.importedAt`; the first invoice paid here stamps
  `legacyEndedAt` (`LegacySubscriptionService`, an `InvoicePaidNotifier`
  listener that runs after the renewal mail). Legacy = imported and not ended;
  the one rule lives in `subscription/legacy-subscription.ts` — use it, never
  the importers' `fm_*`/`wc_*`/`nw_*` properties. Filterable as
  `SubscriptionFilter.legacy` and `MailAudienceInput.isLegacy`; a flow says whom
  it is for in `SubscriptionFlow.legacy` (`[true]`, `[false]` or both), matched
  in three places (`subscription-event-dictionary.ts` twice,
  `subscription-flow.resolver.ts`). The columns are always written; the feature
  only gates the editor and narrowing a flow. A legacy-only flow needs every
  event itself: the default flow replaces a whole flow, never a single event.

- Gotenberg (self-hosted, the default; `gotenberg` service in docker-compose)
- Cloudflare Browser Rendering

A template's `letterAppendixId` (an uploaded pdf `Document`, e.g. a static
QR-bill) is appended after rendering by `appendPdf` (pdf-lib, renderer-agnostic)
— CH recipients only, padded to an odd page for duplex (Pingen's QR paper rules).
A document the sender hands in (`attachment`, e.g. the Bexio invoice with its
per-invoice QR-bill) is appended the same way and takes the static appendix's
place.

### Letter delivery states (webhook + poll)

A letter is a `MailLog` row with `channel = letter`; its state comes from the
provider's webhook at `/letter-webhooks/<settingLetterProvider id>` (register
that URL at Pingen, with the signing key from the integration form). The
fallback is `LetterLogSyncService` (`libs/letter/api`), called by the mail
log's `syncMailLogStates` mutation and by the nightly step `letterLogSync`: it
asks the provider about letters still `submitted`/`accepted`/`actionRequired`,
and about `dispatched` ones for 30 days after `sentDate` (returned post is
reported late). One GET per letter, so the nightly limit (2000) is what bounds
the calls. Webhook and poll share `shouldUpdateLetterLogState`: a state only
moves forward, and `actionRequired` ranks with `accepted` because a Pingen
issue can be resolved and the letter printed after all.

`actionRequired` vs `rejected`: Pingen's `issues` webhook (and the polled
statuses `action_required`/`invalid`) mean Pingen **has** the letter and holds
it until someone deals with it there; `rejected` means it never got in (upload
failed, no account, pdf not rendered). A letter Pingen no longer knows (404 on
the poll) that was not printed yet becomes `canceled`: someone removed it there.
Pingen keeps no track of duplicates, so the nightly `invoiceLetters` step
(`postInvoiceLetter`) never uploads again what Pingen stores. It retries only
uploads that failed outright, and, with the integration's «send letters
automatically» on, replaces a held letter on a later night after
`LetterSender.withdrawHeldLetter` re-read its status and deleted it at Pingen;
it writes the replacement's entry (`rejected`, no `providerLetterID`) in the
same transaction, and the replacement is posted under that id, so a send that
dies on the way is retried instead of the cancelled one reading as settled.
With that setting off a held letter is left to the people confirming letters
in Pingen.

### Template attachments (Word → pdf)

`MailTemplateAttachment` rows (ordered by `position`) attach `.docx` documents
to a template. Every send of it — `/mailsend`, test mails and the subscription
flows — fills each one in with the template's `{{placeholders}}`
(`renderDocxTemplate`, `libs/template/api`: joins the runs Word splits a
placeholder into, per paragraph, xml-escapes values, turns their newlines into
`<w:br/>`, fills link addresses in the `.rels` parts, and drops every other
`TargetMode="External"` relationship so LibreOffice fetches nothing; field
codes and custom-xml content controls are not filled), converts it through
Gotenberg's LibreOffice route (`PdfRenderer.convertDocument`; Cloudflare
refuses, `canConvertDocuments()` says so) and attaches the pdf. A letter prints
them after its pages and before the appendix or the sender's document above (A4
only, each on its own sheet in duplex). The work is `DocumentAttachmentRenderer` (`libs/letter/api`),
handed to `MailContext` through the `MAIL_ATTACHMENT_RENDERER` token the way
`LETTER_SENDER` is; while `paper-letters` is off it attaches nothing. An
attachment that cannot be rendered fails its mail with a `MailAttachmentError`
(logged `rejected`); the nightly job skips that recipient like a
`LetterDeliveryError` instead of stopping the run, and a `/mailsend` job stops
after three in a row (the rest stays pending). After three failed conversions
in a row the renderer pauses conversions for a minute, failing at once instead
of waiting for Gotenberg's 60 s timeout. Saving attachments needs
`isAvailable()` (the flag and a converting renderer), at most 5 documents and
15 MB (`MAX_TEMPLATE_ATTACHMENTS`, `MAX_ATTACHMENT_BYTES`, also checked on the
rendered pdfs), and a template that is no system mail. `UserFlow`/`SystemMail`
sends (login link, password reset, …) never render attachments, and
`updateSystemMail` refuses a template with any. A document still attached
cannot be deleted. Rendered files are cached by content hash (20 files and
50 MB per cache and API instance), so a document without per-recipient
placeholders is converted once per send job, not once per recipient; one with
them (`{{purl}}`, a name) costs a LibreOffice conversion per recipient (a send
job converts one after the other, ~1–3 s each), so a large send keeps
LibreOffice busy for hours; Chromium (html letters) has its own queue
(`--chromium-max-queue-size` vs. `--libreoffice-max-queue-size`). Run
Gotenberg with `--libreoffice-deny-private-ips` so nothing a document points
at (e.g. an `INCLUDEPICTURE` field) reaches internal networks; the `.rels`
stripping is only defence in depth.

### Letter layouts (Briefpapier)

`LetterLayout` rows (`letter_layouts`, CRUD in `libs/letter/api/src/lib/letter-layout/`,
editor under `/letterlayouts`) hold header and footer HTML plus their band
heights. A letter prints on the template's `letterLayoutId`, else on the row
with `isDefault`, else bare (`LetterContext.resolveLayout`). The bands are
`position: fixed` so Chromium repeats them on every page, and the body sits in
a table whose repeated `thead`/`tfoot` spacers keep the text out of them; see
`composeLetter` in `libs/letter/api/src/lib/letter-renderer.ts`. Bands are
capped at 40mm so a header cannot reach Pingen's franking zone, and the page 1
address window stays at 60mm whatever the header height. Header and footer
HTML take the same `{{placeholders}}` as the body. Images must be absolute
URLs the renderer can fetch (Gotenberg in docker cannot resolve `localhost`),
with a fixed `height` so the logo stays inside its band. Mails never see a
layout: only the letter path consults it.

## Analytics Provider

Website tracking (website settings; Next tenants render `ThirdPartyScripts`
from `@wepublish/utils/website/next` in `pages/_app.tsx`, TanStack tenants
render `Analytics` from `@wepublish/utils/website/tanstack` in `src/app.tsx` —
add a new script to both):

- Google Analytics
- Google Tag Manager
- Plausible
- Piwik PRO
- Umami (Umami Cloud script, key = website ID; optional `excludedSearchParams`
  are stripped from `url`/`referrer` by an inline `data-before-send` hook from
  `libs/utils/website/src/lib/umami-before-send.ts`, rendered before the tag)

Hot & Trending (analytics integrations, `settings.analyticsProvider`):

- Google Analytics (`libs/google-analytics/api`, row `google-analytics`)
- Plausible (`libs/plausible/api`, row `plausible`, Stats API v2)
- Umami (`libs/umami/api`, row `umami`, `/websites/:id/metrics`)

Each row is created on boot by its `*DbConfig.initDatabaseConfiguration()`.
The `hotAndTrending` flag picks the provider that answers the `hotAndTrending`
query (`AnalyticsProviderHotAndTrendingDataSource` in `libs/article/api`);
setting it on one row clears it on the others. Plausible and Umami keep their
api key encrypted in `credentials` and take an optional `url` for self-hosting.

## We.Publish login (auth.wepublish.cloud)

We.Publish staff sign in to any editor through Zitadel at
`auth.wepublish.cloud` ("Anmeldung für We.Publish-Mitarbeitende", a quiet
link below the login card via `LoginTemplate`'s `footer`). Code
in `libs/session/api/src/lib/wepublish-*.ts`, editor side in
`apps/editor/src/app/wepublishLogin.ts`.

- `APP_ENVIRONMENT` picks client and Zitadel role: `production` → client
  `399257510109839364` + `login-cms-admin-production`; `staging` / `review` →
  client `399257571782819844` + `login-cms-admin-staging` / `-review`; any
  other value (e.g. `local`) → staging client + review role. Unset
  `APP_ENVIRONMENT` or `EDITOR_URL` turns the login off (`wepublishLogin` is
  null, the button hides).
- The redirect URI is always `EDITOR_URL/login/wepublish`, built by the API —
  each editor URL must be registered in the Zitadel app.
- Authorization code + PKCE, public client (no secret). The code comes back in
  the fragment, which `captureWepublishLoginResult()` in `main.tsx` removes
  before Sentry starts. `createSessionWithWepublishLogin(code, codeVerifier)`
  redeems it, verifies the ID token (issuer, audience, `azp`, JWKS), and reads
  email, names and `urn:zitadel:iam:org:project:roles` from userinfo.
- Refused unless the role for this environment is present, the ID token's
  `amr` contains `mfa` and the email is verified.
- The account is found by `users.wepublishLoginSubject` (Zitadel `sub`), else
  by email, else created (`admin`, no welcome mail). Every login resets it to
  `roleIDs: ['admin']`, `active: true` and Zitadel's names. Connecting an
  account ends all its other sessions.
- A connected account is read-only: `assertNotManagedByWepublishLogin`
  (`libs/user/api`) refuses `updateUser`, `resetPassword`, `deleteUser`,
  `resetUserTotp` and the person's own `updateCurrentUser`, `updatePassword`,
  `uploadUserProfileImage` and email change. `SensitiveDataUser.managedByWepublishLogin`
  tells the editor, which shows the account read-only. Internal code calling
  `UserService` directly (the login's own reset) is not affected.
- A connected account (`wepublishLoginSubject` set) can sign in no other way:
  `createSession` and website-audience `createSessionWithJWT` throw
  `WepublishLoginOnlyError`. Only the editor's own preview JWT
  (`createJWTForWebsiteLogin`, audience `preview`) still works.
- Sign-ins, refusals, user creation and resets are written to the audit log
  under `createSessionWithWepublishLogin`.
- **Impersonation.** The Zitadel role `impersonate-cms` (any environment) marks
  the session `sessions.canImpersonate`; `currentSession` reports it. The user
  view then offers "Als diese Person anmelden": `impersonateUser(userId,
  reason)` returns an editor session of the user, and
  `createWebsiteImpersonation(userId, reason)` a 60-second single-use grant
  (`impersonation_grants`, audience `impersonation`) that the website redeems
  through `createSessionWithJWT`, handed over by the preview handshake
  (`startPreviewHandshake`). Both sessions last an hour, carry
  `impersonatedBy` (the supporter's email) and `impersonationReason`, cannot
  impersonate themselves and are refused for inactive and We.Publish
  accounts. The editor keeps the supporter's token under
  `wepublish/impersonator-session` and shows `ImpersonationBar`; the website
  shows its own bar from `withJwtHandler`. Every action in such a session
  carries `impersonatedBy` in the audit log.
- An impersonation cannot outlive itself or leave access behind:
  `createJWTForWebsiteLogin` (the editor preview) in an impersonated session
  hands the website a grant for the same supporter, reason and remaining time
  (`ImpersonationService.continueOnWebsite`) instead of an ordinary preview
  JWT, and `assertNotImpersonating` (`libs/authentication/api`) refuses
  password and email changes, API tokens, external-app tokens and 2FA setup.
- We.Publish login sessions last 12 hours (`WEPUBLISH_LOGIN_SESSION_MS`), so
  removing a Zitadel role takes effect within half a day.

## We.Publish One

The One dashboard (`WEP_ONE_URL`) and the API authenticate each other with EdDSA
JWTs verified against the other side's JWKS — no shared secret, no stored
credentials. `libs/one/api` holds the client, the heartbeat and the guards;
`@OneScopedJwt(scope)` is the only way into a One-facing resolver, and the
global guard denies anything without it.

One has no impersonation API any more. We.Publish support impersonates from
the editor instead (see the We.Publish login below).

**Feature toggles** come from One too: per medium, staff-only (One's
`ClientFeatures`).
- Every heartbeat sends the registry (`FEATURES` in `libs/features`). One
  answers `200 {features: {key: bool}}`, the complete state, which
  `FeaturesService.apply` stores in `medium_features`; a key One leaves out is
  switched off.
- One also pushes a change at once via `applyMediumFeatures` (scope
  `write:features`).
- A `204`, an older One or One being down changes nothing: the last known
  state stays. `WEP_FEATURES=a,b` switches flags on locally or in review
  builds without One.

## Accessibility (Ginto)

Venue accessibility comes from the Ginto GraphQL API, the successor of Pro
Infirmis' ZUERST (`libs/event/api/src/lib/ginto/`, BKa dossier D104). There is
no sync job and no copy in the database: a `Place` stores only `gintoEntryId`,
and `GintoService` reads the entry (`entry(entryId)`), the rating catalogue
(`availableDefaultRatings`) and the editor's search (`entriesBySearch`) on
demand through the shared `ginto` namespace of `NamespacedCache` (entries and
ratings 24 h, searches 1 h; failures are never cached). `GINTO_API_KEY` switches
it on, `GINTO_API_URL` points it at another endpoint.
`Place.proInfirmisPictograms` keeps the ZUERST shape and its legacy numeric ids
(`GINTO_RATING_LEGACY_IDS`, part of BKa's public contract), and the event filter
`accessibilityProInfirmis` reads every linked venue's entry through the cache to
find the matching places. Specs mock `fetch` or `GintoClient`; never call Ginto
from a test.
