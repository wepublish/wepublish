---
paths:
  - "libs/letter/**"
  - "libs/template/**"
  - "libs/membership/**"
  - "libs/print-issue/**"
  - "libs/mail/**"
---

# PDF Renderer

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
  mail|letter, `origin` manual|suggestion|userChoice, reason, who/when. No row
  = mail. `userChoice` is the person's own wish (`setUserDeliveryMode(userChoice:
  true)`, the user page dialog asks whose decision it is): final like `manual`,
  and a switch of a whole audience leaves it alone. `set()` checks the postal
  address only on a real switch to letters, so the wish of someone already on
  letters can still be noted or taken back.
  Service `libs/membership/api/src/lib/delivery-mode/`, permission
  `CanManageUserDeliveryMode`, resolver gated by both letter features.
- A template is written per channel: `MailTemplate` is the group,
  `MailTemplateVariant` (`mail_templates.variants`, unique per template +
  `MailChannel`) holds subject, body, its own attachments and — letter only —
  the layout.
  Sends read the variant of their channel (`requireTemplateVariant`); the
  content columns left on `mail_templates` are dead until a follow-up
  migration drops them. Routing, not fan-out: a letter reader whose template
  has no letter variant gets the email. A flow or system mail needs a mail
  variant; letter-only templates are for manual sends. Removing a variant is
  `deleteMailTemplateVariant` — `updateMailTemplate` never drops one. A
  letter variant with `sameAsMail` keeps no subject/body: `findTemplateVariant`
  hands back the mail variant's on the letter's layout, so read variants
  through it, never the row. Such a letter also prints the mail variant's
  attachments unless `ownAttachments` is set: read them through
  `loadAttachmentIds(prisma, templateId, channel)` /`attachmentIdsFor`
  (`libs/mail/api`), never from the row. The editor gives a new template such a
  letter by default. The template table sorts, filters and pages in the
  browser (`template-table.ts`) over `MailTemplateList`; its extra row fields
  (`letterLayoutName`, `memberPlans`, `attachmentNames` and its letter alias
  `letterAttachmentNames`) are batched and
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
  so the next run tries again (cancelling would not, see [gotchas-api.md](../rules/gotchas-api.md)), and the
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
  decisions and a person's own wish (`userChoice`) are never suggested again,
  in either direction. A suggestion is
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
  preference rows only keep their last change. `setForAudience` never touches
  a `userChoice` row: a wish for another channel is skipped and counted in
  `skippedUserChoice`, a wish for the target channel is left as it is. The
  preview's `userChoiceCount` and `withoutAddressCount` are disjoint (a wish
  counts first, as in the switch), because the wizard adds them up. The history view lists them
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

What a letter prints after its pages («Zusatzseiten») are the letter
variant's attachments, see "Template attachments" below: appended after
rendering by `appendPdf` (pdf-lib, renderer-agnostic), each padded to an odd
page for duplex, for every recipient, abroad too. A document the sender hands
in (`attachment`, e.g. the Bexio invoice with its per-invoice QR-bill) is
appended last, the same way, but for CH recipients only (Pingen's QR paper
rules). `MailTemplateVariant.letterAppendixId`, the single pdf slot letters had
before, is dead: migration `20261203150000` moved it into the letter's list,
and a follow-up migration drops the column.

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

### Template attachments (Word → pdf, pdf as it is)

`MailTemplateAttachment` rows (ordered by `position`) attach `.docx` and `.pdf`
documents to a **variant** of a template: the mail variant's are the email's
attachments («Anhänge»), the letter variant's the pages printed after the
letter («Zusatzseiten»). A letter with `sameAsMail` and without
`ownAttachments` keeps no rows and takes the mail variant's
(`attachmentIdsFor`). A pdf is handed on as uploaded (checked for `%PDF-`),
with no placeholders and no renderer, so it works without Gotenberg. Every
send of a Word document — `/mailsend`, test mails and the subscription
flows — fills it in with the template's `{{placeholders}}`
(`renderDocxTemplate`, `libs/template/api`: joins the runs Word splits a
placeholder into, per paragraph, xml-escapes values, turns their newlines into
`<w:br/>`, fills link addresses in the `.rels` parts, and drops every other
`TargetMode="External"` relationship so LibreOffice fetches nothing; field
codes and custom-xml content controls are not filled), converts it through
Gotenberg's LibreOffice route (`PdfRenderer.convertDocument`; Cloudflare
refuses, `canConvertDocuments()` says so) and attaches the pdf. A letter prints
its documents after its pages and before the sender's document above (A4
only, each on its own sheet in duplex). The work is `DocumentAttachmentRenderer` (`libs/letter/api`),
handed to `MailContext` through the `MAIL_ATTACHMENT_RENDERER` token the way
`LETTER_SENDER` is; while `paper-letters` is off it attaches nothing. An
attachment that cannot be rendered fails its mail with a `MailAttachmentError`
(logged `rejected`); the nightly job skips that recipient like a
`LetterDeliveryError` instead of stopping the run, and a `/mailsend` job stops
after three in a row (the rest stays pending). After three failed conversions
in a row the renderer pauses conversions for a minute, failing at once instead
of waiting for Gotenberg's 60 s timeout. Saving attachments needs
`isAvailable()` (the flag), for a Word document also `canConvert()` (a
converting renderer), at most 5 documents and 15 MB per variant
(`MAX_TEMPLATE_ATTACHMENTS`, `MAX_ATTACHMENT_BYTES`, also checked on the
rendered pdfs), and for the mail variant a template that is no system mail.
`UserFlow`/`SystemMail` sends (login link, password reset, …) never render
attachments, and `updateSystemMail` refuses a template whose mail variant has
any. A document still attached
cannot be deleted. Rendered files are cached by content hash (20 files and
50 MB per cache and API instance), so a document without per-recipient
placeholders is converted once per send job, not once per recipient; one with
them (`{{purlCode}}`, a name) costs a LibreOffice conversion per recipient (a send
job converts one after the other, ~1–3 s each), so a large send keeps
LibreOffice busy for hours; Chromium (html letters) has its own queue
(`--chromium-max-queue-size` vs. `--libreoffice-max-queue-size`). Run
Gotenberg with `--libreoffice-deny-private-ips` so nothing a document points
at (e.g. an `INCLUDEPICTURE` field) reaches internal networks; the `.rels`
stripping is only defence in depth.

### The address block

`toLetterAddress` (`libs/letter/api/src/lib/letter-recipient.ts`) reads a
user's two address lines (with `readAddressLines` from
`libs/template/api/src/lib/postal-address.ts`): the first is the street, the second
(`streetAddress2`, the editor's «Zusatz») is the `addition` printed between
name and street — for every reader, with or without a company. A line that is
a P.O. box or ends in one after a comma («Redaktion, Postfach 334») gives its
box to `pobox`, printed below the street as Swiss Post wants it. An empty
first line still leaves the street to the second. Nothing guesses which line
«looks like» a street: a street stored in the second line is a data error.

The country goes through `letterCountry`: `normalizeCountry` first (the
short list shared with the bexio contact), then any country name in German,
French, Italian or English from `i18n-iso-countries` («USA», «Niederlande»).
Postcodes keep 10 characters.

`formatAddressLines` (`letter-renderer.ts`) breaks name and addition over at
most two lines each by their measured width (Helvetica widths from pdf-lib;
Gotenberg prints Liberation Sans, same widths) and never returns more than
six lines, Pingen's limit: the P.O. box goes first when there is a street,
then the addition. Six lines print at 10pt so they fit the 25.5mm window;
`MailLog.addressSnapshot` goes through the same function, so the mail log
shows what was printed.

**Address placeholders.** The same reader feeds the template placeholders
`{{user_address_street}}`, `_addition`, `_pobox`, `_zipCity` and `_block`
(`deriveAddressFields`, called from `deriveComputedFields`), next to the
stored fields (`{{user_address_city}}` …). They work in mails, letters and
Word attachments. `user_address_block` is derived with `\n`: an html body
gets `<br>` (`withHtmlLineBreaks`, in `composeMail` and `composeLetter`), a
subject `, ` (`withoutLineBreaks`), text parts and Word take it as it is. A
sender that hands `MailController` a user without the `address` key has it
looked up (`recipientWithAddress`); `address: null` means «has none» and is
not looked up again. A new placeholder must also go into the editor's
hand-kept list (`mail-placeholders.ts`) and the three locale files.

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
