# Newsletter delivery over SMTP: implementation plan

Status: agreed on 2026-12-14; M0 in progress, nothing implemented yet. Every decision is made (D1–D13, P1–P16), and three reviews of the same day are worked into the text. Still open, and blocking nothing before M3: two points about Brevo, checked with the first real mails (O8). Also open: what Mailchimp's Replicate does to a campaign's title, checked when M5 starts (§6.11).

Each decision carries a label:

- **Decided**: agreed, build it this way. D1–D13 were decided first; P1–P16 began as this plan's proposals and were agreed on 2026-12-14, P5 with a change. They keep their labels, which the sections below cite.
- **Open**: needs a decision or a check before the milestone named.

## 1. Goal

Today the newsletter editor (`libs/newsletter`, feature `newsletter-editor`) builds an issue and pushes it into a Mailchimp draft. Someone then sends the draft in Mailchimp.

Long term, the editor should send newsletters itself, over SMTP. That needs:

1. a queue (`@nestjs/bullmq`) that carries the send;
2. delivery over SMTP;
3. merge tags in the editor, fed by the same data the Mailchimp sync uses today;
4. merge tags resolved per recipient before delivery;
5. click tracking through a redirect;
6. open tracking that tells human opens from machine opens;
7. analytics for deliveries, opens, clicks, bounces and unsubscribes.

The Mailchimp path keeps working until the last medium has moved off it.

## 2. Decisions

### Decided

- **D1 · BullMQ for newsletters only.** Sending runs on BullMQ through `@nestjs/bullmq`. The communication tool (`MailSendJob`, `/mailsend`) keeps its Postgres job loop, and transactional mail (`MailContext`) stays as it is.
- **D2 · A separate Redis instance.** The queue runs on its own Redis, not on the shared Dragonfly (`dragonfly01`). That instance is not provisioned yet (see §8).
  - Dragonfly's per-medium ACL refuses `CLIENT` and `SCRIPT`, and Dragonfly only runs BullMQ's Lua scripts with instance-wide flags. Changing either would affect every medium.
- **D3 · One job per recipient, not batches.** BullMQ's limiter counts jobs, so with one mail per job the limit is a number of mails. Retries and stall recovery then apply to one mail at a time.
- **D4 · Postgres keeps the record; BullMQ only executes.** Each recipient gets a `NewsletterDelivery` row in Postgres. BullMQ removes finished jobs, but the row has to live on:
  - tracking and unsubscribe tokens point at it;
  - bounces arrive days later;
  - analytics need the history.
- **D5 · Subscriber lists come from PR #3096** (`NewsletterList`, `NewsletterSubscriber`). It needs a rebase first (§6.1).
- **D6 · Every campaign is delivered at most once.** There is no separate send entity. The send's state and snapshot live on `NewsletterCampaign`, and `NewsletterDelivery` is the join of campaign and subscriber.
  - A campaign can be scheduled again only while its send never started: `startedAt` is empty (cancelled while scheduled or preparing, or a failed prepare). `startedAt` is set by the same update that first makes the campaign `sending`, before any mail job can claim a row (§6.4). So no claimed, in-flight or `unknown` row can belong to a campaign that is scheduled again.
  - To send an issue again, duplicate the campaign.

D7–D13 were the open points O1–O7 of the first draft, decided on 2026-12-14.

- **D7 · Brevo's SMTP relay sends the newsletters** (`smtp-relay.brevo.com`, port 587 with STARTTLS), from a dedicated subdomain of each medium's domain. Bounces and complaints arrive through Brevo's webhook (§6.8), which `libs/mail` already knows from transactional mail. Our own mail server is out of scope. Brevo confirmed on 2026-12-14 that newsletters may go through the relay and that its own tracking can be switched off; what is left to check is in O8.
- **D8 · Merge-field definitions get a table of their own,** `newsletter_merge_fields` (§5): tag, label, description, expression and fallback. A migration fills it once from `SettingSyncProvider.mailchimp_mergeFieldMappings`, and from then on the Mailchimp sync reads it too, so the definitions outlive Mailchimp (§6.2). The definitions belong to the medium, not to a sync configuration, so this needs at most one sync configuration per medium (P12).
- **D9 · Subscribed Mailchimp contacts without a user become users without a password** (§6.11). Contacts of any other status carry no consent worth creating a person for and are left out. Delivery rows, address evidence, consent and personal links are all keyed by user, so there is no second path keyed by address. Evidence goes through a recorder method keyed by user (§6.7).
- **D10 · Tracking is on by default, with a switch per medium and per campaign.** Each medium has two settings, `newsletterTrackOpens` and `newsletterTrackClicks`, both on by default, and the send dialog can turn either off for one campaign. There is no "counts only" mode. Each medium publishes the privacy-policy paragraph itself; we supply a draft (M3).
- **D11 · No queue Redis on review environments.** The SMTP channel is unavailable there (`newsletterSmtpAvailable` is false), and the Mailchimp channel works as before. Sending is tested on the local stack against Mailpit, the E2E journey included (§10), and then on the first medium (M3, M5).
- **D12 · One shared queue Redis, with a key prefix and a user per medium,** like the Dragonfly setup. `NEWSLETTER_QUEUE_PREFIX` is required, and each medium's user may only touch `<prefix>:*` (§8).
- **D13 · Brevo's shared IPs, and a ramp-up per medium.** Over 2–4 weeks the SMTP sends reach a growing share of the list, most engaged readers first, while Mailchimp keeps sending the same issue to the rest (§6.11). No dedicated IP. The ramp warms the new sending subdomain (D7) and the new Brevo account (P10), not an IP: Brevo's shared IPs have their reputation already, but mailbox providers rate a new signing domain on its own. Kept for every medium on 2026-12-14, whatever its list size.

### Decided on 2026-12-14: the former proposals

All sixteen were agreed as written, except P5: the public pages moved from the API to the tenant websites.


- **P1 · Keep the Mailchimp syntax.** The issue document keeps Mailchimp's merge-tag syntax, so the renderer's output stays the same for both channels. SMTP sends run it through our own interpreter (§6.2).
- **P2 · Share the sync's expression evaluator.** Move it out of `MailchimpSyncService` into a module that the sync and the newsletter both call, so both channels see the same data by construction.
- **P3 · One list per campaign.** That gives a single `List-Id` and makes unsubscribing unambiguous. Other lists can still be used inside an issue through conditional blocks (`kind: 'list'`, SMTP only: P15).
- **P4 · Simple test sends.** At most 10 addresses, sent straight from the resolver, without tracking and without delivery rows.
  - They need an SMTP campaign with a list, which the campaign gets with its channel (§6.10): the list fills `LIST:NAME`, the other list tags and `List-Id`.
  - Links go to their original URLs and `ARCHIVE` to the campaign's web version on the website. `UNSUB` points to the website's test unsubscribe page and `List-Unsubscribe` to a test endpoint; neither changes anything (§6.5).
  - Before the first prepare there is no snapshot. The web version then shows the current document, so a test mail's `ARCHIVE` link shows the draft as it is now (§6.5).
  - Tracking is therefore calibrated with real campaigns to an internal list, never with test sends (M3).
- **P5 · The tenant websites serve the public pages.** The unsubscribe page and the web version are website pages in the medium's own layout: `<WEBSITE_URL>/newsletter/unsubscribe/<token>` and `<WEBSITE_URL>/newsletter/issue/<token>` (§6.5). They follow `confirm-email`: a page factory in `@wepublish/utils/website/next`, a route factory in `@wepublish/utils/website/tanstack`, and a short route file in every tenant app of both stacks. The API keeps what no reader looks at: the RFC 8058 one-click target, the pixel and the click redirect, under `trackingBaseUrl`. A medium's website must have both routes before its first SMTP send (§8). Chosen over plain API pages so that readers who unsubscribe or read an issue online stay on the medium's site.
- **P6 · The send rate is an env var** (`NEWSLETTER_SEND_RATE_PER_HOUR`). It belongs to the relay account, not to editors, and `@Processor` options are fixed when the worker starts.
- **P7 · A frozen snapshot, and a locked campaign.** The prepare job stores the HTML, text, links and web version on the campaign. It also stores the merge-field definitions and the sender and list values they use. From then on the document cannot be edited, and only the recipient's own data is read at send time. The report, the web version and the click map always show what went out.
- **P8 · One SMTP pool per worker process.** Use nodemailer with `pool: true`, not `SmtpMailProvider`, which opens one connection per mail and cannot set headers. Reuse only its `isTransientSmtpError` classification, extracted into a function both paths call.
- **P9 · No reconciler.** BullMQ covers retries, stalled workers and delayed starts. One completion check, run by every mail job and by each move into `sending`, notices when a campaign is complete. The one case BullMQ cannot cover, lost Redis data, is detected when a campaign is read and fixed with the resume button (§6.4).
- **P10 · A Brevo account per medium, for newsletters only.** Not the account a medium may already use for transactional mail, and not one shared between media:
  - Brevo's blocked contacts are account-wide and block every transactional mail (`.claude/rules/external-mail.md`). In a shared account, one spam complaint about a newsletter would cut the reader off from login links and invoices, or from another medium's newsletter.
  - Brevo documents its tracking as an account setting. Switching it off for newsletters must not end the `clicked` evidence that transactional mail through Brevo records today (`brevo-mail-provider.ts`).
  - Newsletter complaints then never weigh on the reputation of transactional mail.
- **P11 · At most once per recipient, also over SMTP.** SMTP offers no idempotency, and reusing a Message-ID deduplicates nothing. So a failure whose outcome is unknown is never retried. That is a failure after the message was handed over, before the relay answered. It marks the row `unknown`. Only failures known to have happened before the relay took the message are retried (§6.4).
  - The cost: a dropped connection now and then leaves a reader without the issue. The report shows those rows.
  - The alternative, at least once, would retry them and accept a rare duplicate. That contradicts D6.
  - An `unknown` row becomes `sent` with the first proof that the mail went out: any relay event for it (§6.8), any hit on its pixel or links, whatever the verdict (§6.7), or an unsubscribe through its link (§6.8). Only the state changes; nothing is sent again. Hits stop promoting at the roll-up, when they stop being recorded; relay events and unsubscribes keep promoting after it (§6.9).
- **P12 · One Mailchimp sync configuration per medium.** The definitions table (D8) holds one set per medium.
  - `createSyncProviderSetting` has refused a second row since 2026-10-07 (#3115). The newsletter already uses the first enabled row (`NewsletterMailchimpService.config`). But `MailchimpSyncService.executeAllSync()` syncs every enabled row, and rows created before that date may exist.
  - M0 counts the rows on every medium and merges extra ones by hand. The D8 migration refuses to run where there is more than one row (§6.2).
  - Scoping definitions per configuration was rejected: an SMTP campaign has no configuration to choose them by, and the definitions must outlive Mailchimp.
- **P13 · Outcomes are set, engagement is derived.** This is the delivery row's data model (§5, §6.8, §6.9).
  - Outcome fields are written once, by the event that brings them, and never recomputed: delivered, soft bounce, hard bounce, block, complaint, unsubscribe. The first event wins. Duplicate or out-of-order webhooks and the event pruning cannot change them.
  - Opens and clicks are recomputed from events until the campaign is rolled up, 90 days after its send started. They are frozen after that, and later opens and clicks are not recorded.
- **P14 · Retention per reader.** This goes into the privacy paragraph (M3).
  - Shortened IP and user agent: 30 days after each hit.
  - Raw events: until the roll-up, 90 days after the send started.
  - Open and click data on the delivery row, and the `clicked` evidence a newsletter click leaves: 12 months after the send started. Only the address's newest click is kept after that, as proof that the address works, and it no longer names the issue (§6.9).
  - Every other clock runs from `startedAt`, not `finishedAt`: a campaign left paused never gets a `finishedAt`, and its data must expire all the same.
  - The delivery record keeps address, state, send time, bounce, block, complaint and unsubscribe for as long as the campaign exists. It is deleted with the reader's account.
- **P15 · Issues that go out through both channels use `interest` conditions only.** During a ramp (D13) the same document goes to SMTP and to Mailchimp, and Mailchimp cannot evaluate a list of ours. So `list` conditions exist in SMTP campaigns only, and the Mailchimp `publish` refuses them (§6.2).
- **P16 · No local sign-up for a list while Mailchimp sends it** (§6.11). While a list's `rampState` is anything but `smtp`, auto-subscribe skips it and the website's subscribe refuses it. Sign-ups keep going through the `mailchimp-form` block and arrive with each import. Unsubscribing here always works. So nobody can join a list here who would get no issue from either channel: none from Mailchimp, which does not know them, and none over SMTP, which reaches ramped readers only. Pushing local sign-ups into Mailchimp would be a second sync in the other direction, so it is left out (§13). Each medium confirms before its ramp that its websites sign up through Mailchimp only (§8, onboarding).

### Open

- **O8 · What is left to check with Brevo** (before the first real send, M3). None of it blocks building M2. Brevo's documentation and Brevo answered three of the five points on 2026-12-14; points 1 and 3 need the first real mails:
  1. **Probably settled; confirm with the first relay mail.** Does Brevo's webhook return `X-Mailin-custom` for relay mail too? Its transactional webhook docs list the field in every email event's payload. A Brevo moderator confirms it is the one custom header passed through. If the first relay mail's events lack it, the fallback correlation in §6.8 applies.
  2. **Answered: 100 mails an hour, raised to 1000.** The relay allows a new account 100 mails an hour. Brevo agreed on 2026-12-14 to raise it to 1000 an hour. `NEWSLETTER_SEND_RATE_PER_HOUR` follows it (§7). At 1000 an hour, an issue to 10,000 readers takes 10 hours (§12).
     - Each newsletter account (P10) starts at 100 again and needs the same raise. That is part of onboarding (§8, step 2).
     - Ask for more once the sending domain has a history.
  3. **Partly answered: Brevo adds its own `List-Unsubscribe`.** Brevo's help centre says it adds the header to campaign and transactional mail alike. Support can remove it only for mail the recipient triggered, such as password resets, which newsletters are not.
     - Still unknown: whether Brevo then keeps ours, replaces it, or sends both. Check the raw headers of the first relay mail (M3); the answer goes into §6.8.
     - If mail clients use Brevo's header, a reader's one-click unsubscribe reaches us as Brevo's `unsubscribed` event, and §6.8 handles it.
     - No source mentions a footer that Brevo adds to relay mail. The same mail shows it.
  4. **Answered: `id` names the webhook, not the event.** Every email event table in Brevo's transactional webhook docs describes `id` as the "webhook id". So the newsletter keys raw events on `message-id`, event name and `ts_event` (§6.8). `brevo-mail-provider.ts` builds its `providerEventId` from `id` (`brevo:<id>:<event>`), and `EmailQualityEvent.providerEventId` is unique with `skipDuplicates`. So for transactional mail, only the first event of each type per webhook is ever stored. That is a bug in production code, to fix on its own, not as part of this plan.
  5. **Answered: Brevo never turns a soft bounce into a hard bounce.** Its help centre: Brevo retries a soft bounce for 36 hours, then reports it as a soft bounce. Its blocklisting after five soft bounces applies to campaigns, not to transactional mail. So the soft-bounce rule in §6.8 is the only defence, and it stays.

  Points 1 and 3 are checked with the first real mails and webhooks (M3).

## 3. What exists today

- **Rendering.** `libs/newsletter/email` renders an issue with React Email. The API imports it through `@wepublish/newsletter/email/render`, which sits outside the barrel (see the newsletter entry in `.claude/rules/gotchas-api.md`). `NewsletterRenderService` (`libs/newsletter/api`) resolves the articles and renders.
- **Merge tags.** In `libs/newsletter/email/src/lib/merge-tags.ts`, a merge tag is literal text such as `*|FNAME|*`.
  - `SYSTEM_MERGE_TAGS` lists Mailchimp's system tags.
  - Block conditions are stored as structured data in the document (`MergeCondition`, of kind `field` or `interest`). `conditionTags` turns them into `*|IF:…|*` and `*|INTERESTED:…|*` pairs.
  - `missingRequiredFooterTags` checks that the rendered HTML carries an unsubscribe link and a postal address.
  - The footer block (`blocks.tsx`) also emits `*|IFNOT:ARCHIVE_PAGE|*` … `*|END:IF|*`.
  - The preheader is part of the document (`document.preheader`), and `document.tsx` renders it through `<Preview>`.
- **The tag picker** (`libs/newsletter/editor/src/lib/merge-tags.ts`) bundles the system tags. It fetches the audience's fields and interest groups from Mailchimp through the query `newsletterMergeFields` (`NewsletterMailchimpService.mergeFields`).
- **Campaigns.** `NewsletterCampaign` has `title`, `document`, `status` (active or archived) and the Mailchimp ids. `NewsletterCampaignService.publish` pushes a Mailchimp draft and never sends.
- **Merge data.** `MailchimpSyncService` (`libs/membership/api/src/lib/mailchimp-sync/mailchimp-sync.service.ts`) evaluates `{tag, expression}` mappings from `SettingSyncProvider.mailchimp_mergeFieldMappings`. It loads every active user with their confirmed subscriptions (`getUsersWithSubscriptions`) and evaluates in `evaluateMergeFieldExpression`, which is private today. The expressions:
  - `user.firstName`, `user.name`, `user.id`;
  - `slug:equals:…`, `slug:contains:…`, `slug:contains_any:…`;
  - `active_abo`, `active_abo_with_payment:<method>:<days>`, `retarget:<days>`;
  - `static:<value>`;
  - a pipe between expressions, meaning "the first non-empty one".

  `user.firstName` falls back to «Unbekannt».
- **SMTP.** `libs/mail/api/src/lib/mail-provider/smtp-mail-provider.ts` builds one nodemailer transport per mail and sets no custom headers. `isTransientSmtpError` classifies SMTP 4xx answers and connection errors.
- **Provider errors.** `mail-provider.interface.ts` defines `MailProviderTransientError` (try again later) and `MailProviderRecipientError` (this recipient only).
- **Brevo** (`libs/mail/api/src/lib/mail-provider/brevo-mail-provider.ts`) sends transactional mail through Brevo's REST API, with the mail log id in `X-Mailin-custom`, which Brevo hands back in every webhook event.
  - It maps Brevo's event names to mail-log states and evidence types; `click` becomes `clicked` evidence.
  - It reads Brevo's blocked contacts as a suppression list and polls `smtp/statistics/events`.
  - Its webhook URL carries `?key=`, because Brevo signs nothing.
- **Address evidence.**
  - `EmailQualityEvent` rows are written through `EMAIL_QUALITY_RECORDER` and deduplicated on `providerEventId`. Their types include `hardBounce`, `spamComplaint`, `optedOut` and `clicked`.
  - The evaluator (`libs/membership/api/src/lib/email-quality/`) keeps `UserEmailQuality.level` (`active`, `unknown`, `unresponsive`, `dead`).
  - Placeholder addresses are recognised by pattern (`placeholderEmailPatterns`, `libs/settings/api`).
  - Opens are deliberately not evidence (`mailchimp-campaign-clicks.ts`), because mail clients and scanners load images on their own.
- **PR #3096** (not merged, branched 2026-09-30) lives in `libs/membership/{api,editor,website}/src/lib/newsletter*` and adds:
  - `NewsletterList`, with member-plan eligibility (`requiresSubscription`, `anyMemberPlan`, `isEligibleForNewsletterList`) and `autoSubscribe`;
  - `NewsletterSubscriber`, with `source`, `confirmedAt` and `unsubscribedAt`;
  - double opt-in (setting `NEWSLETTER_DOUBLE_OPT_IN`, user flow `NEWSLETTER_CONFIRMATION`, `AUDIENCE_JWT_SERVICE`);
  - auto-subscribe on new subscriptions in `MemberContext`;
  - a profile section and a list component on the website;
  - editor views for lists and subscribers.

## 4. Architecture

```
Editor ── scheduleNewsletterCampaign ──► newsletter_campaigns (sendStatus, snapshot)   Postgres = record
                                       │
          delayed job prepare:<campaignId>, due at scheduledAt (BullMQ delay)
                                       │
          queue newsletter-prepare ────┤ compile snapshot, resolve audience,
                                       │ write newsletter_deliveries, addBulk mail jobs
          queue newsletter-mail ───────┘ one job per delivery, rate-limited:
                                         load merge scope → personalise → SMTP pool → update row

Inbox ── GET  /nl/o/:token   pixel             ─► newsletter_events (classified) + delivery counters
      ── GET  /nl/c/:token   302 to stored URL ─► newsletter_events + delivery counters
                                                 └► queue newsletter-evidence (2 min delay) ─► clicked evidence
      ── POST /nl/u/:token   one-click unsubscribe (RFC 8058) ─► NewsletterSubscriber.unsubscribedAt
      ── GET  /nl/u/:token   303 to the website's unsubscribe page

Website ── /newsletter/unsubscribe/:token   page with a button ─► unsubscribeNewsletter(token) mutation
        ── /newsletter/issue/:token         web version, one per campaign ◄─ newsletterWebVersion(token) query

Brevo webhook (§6.8) ─► delivery outcome fields + newsletter_events + EmailQualityEvent
```

## 5. Data model

The sketches below use Prisma syntax. Final names are settled during implementation. Ids are `uuidv7()`, as on `newsletter_campaigns`.

```prisma
enum NewsletterCampaignChannel {
  mailchimp @map("mailchimp")
  smtp      @map("smtp")
}

// The stored states; the transitions are the table in §6.4. `stalled` and
// `overdue` are not among them: GraphQL derives them on read (`sendAlert`, §6.4).
enum NewsletterSendStatus {
  scheduled preparing sending paused sent canceled failed
}

model NewsletterCampaign {
  // … existing fields: title, document (it carries the preheader), status (active | archived), Mailchimp ids
  channel NewsletterCampaignChannel @default(mailchimp)

  // Delivery over SMTP, at most once per campaign (D6). Null until it is scheduled.
  // Every change of sendStatus is one conditional update (§6.4).
  sendStatus     NewsletterSendStatus?
  sendGeneration Int       @default(0)  // +1 per schedule; the prepare job carries it (§6.4)
  listId         String?                // P3: one list per campaign, chosen with the channel (§6.10)
  rampSourceId   String?   @unique      // a Mailchimp campaign carrying an SMTP campaign's issue
                                        // to the readers not ramped yet; one per source (§6.4, §6.11)
  scheduledAt    DateTime? @db.Timestamptz(3)
  scheduledById  String?
  startedAt      DateTime? @db.Timestamptz(3) // set with the first move to `sending`, never cleared (D6); retention counts from it (P14)
  finishedAt     DateTime? @db.Timestamptz(3)
  sendError      String?                // why the prepare failed, or why the send paused itself

  // Snapshot (P7), written by the prepare job and never changed once compiledAt
  // is set. html, text and webHtml are large: the list query must leave them out (Prisma `omit`).
  // The preheader is in the document and so in html.
  subject     String?                 // set by the schedule (§6.4), frozen with the snapshot;
                                      // may contain merge tags; defaults to the title
  fromName    String?
  fromAddress String?
  replyTo     String?
  html        String?                 // compiled: merge, tracking and system tags still in it
  text        String?                 // likewise; rendered in the plain-text context (§6.2)
  webHtml     String?                 // the web version, rendered once with the web scope (§6.2)
  mergeScope  Json?                   // the merge-field definitions (tag, expression, fallback) and the
                                      // sender's and list's values that system tags read (§6.2)
  compiledAt  DateTime? @db.Timestamptz(3)

  trackOpens  Boolean?                // the medium's settings, or the send dialog's choice (D10)
  trackClicks Boolean?
  utmCampaign String?                 // null: no UTM parameters (§6.6)
  totalCount  Int @default(0)
  rolledUpAt  DateTime? @db.Timestamptz(3) // set by the roll-up under the row lock; event writes check it (§6.9)

  deliveries NewsletterDelivery[]
  links      NewsletterLink[]

  @@index([sendStatus, scheduledAt])
}

// pending  waiting for its job
// sending  claimed; the mail may be on its way
// sent     the relay accepted it
// failed   refused, or not accepted after every retry
// skipped  never attempted (skipReason)
// unknown  handed over without an answer, or claimed by a worker that died:
//          it may have gone out, and it is never retried (P11). It becomes
//          `sent` with the first proof that it went out (P11)
enum NewsletterDeliveryState {
  pending sending sent failed skipped unknown
}

enum NewsletterSkipReason {
  deadAddress placeholderAddress duplicateAddress repeatedSoftBounce
  unsubscribedMeanwhile userInactive notEligible noAddress canceled
}

// One row per recipient of a campaign: the campaign × subscriber join.
// A row in state `sent` is exactly one email.
model NewsletterDelivery {
  id         String   @id @default(dbgenerated("uuidv7()"))
  createdAt  DateTime @default(now()) @db.Timestamptz(3)
  modifiedAt DateTime @updatedAt @db.Timestamptz(3)

  campaignId   String                 // onDelete: Cascade
  userId       String                 // onDelete: Cascade, like MailLog
  subscriberId String?                // onDelete: SetNull; the history outlives the subscriber row
  email        String                 // lowercased, as sent

  state             NewsletterDeliveryState @default(pending)
  skipReason        NewsletterSkipReason?
  error             String?
  attempts          Int       @default(0)
  sentAt            DateTime? @db.Timestamptz(3)  // the handover began; on `sent` and `unknown` rows (§6.4)
  providerMessageId String?

  // Outcomes (P13): set by the event that brings them, first one wins
  // (COALESCE), never recomputed or cleared. Kept as long as the row (P14).
  deliveredAt    DateTime? @db.Timestamptz(3)  // the relay's `delivered`
  softBouncedAt  DateTime? @db.Timestamptz(3)
  bouncedAt      DateTime? @db.Timestamptz(3)  // hard bounces only
  blockedAt      DateTime? @db.Timestamptz(3)  // the relay refused to pass it on
  complainedAt   DateTime? @db.Timestamptz(3)
  unsubscribedAt DateTime? @db.Timestamptz(3)
  softBounceDetail String?                     // the relay's reason, one field per outcome, each
  bounceDetail     String?                     // set with its own date: a soft bounce's reason
  blockDetail      String?                     // never hides a later hard bounce's or block's

  // Engagement (P13): recomputed from newsletter_events after every event and every
  // reclassification (§6.7) until the campaign is rolled up (§6.9), then frozen.
  // Cleared 12 months after the send (P14).
  firstOpenAt      DateTime? @db.Timestamptz(3)   // any verdict
  firstHumanOpenAt DateTime? @db.Timestamptz(3)   // likelyHuman; includes opens implied by a click
  firstClickAt     DateTime? @db.Timestamptz(3)   // likelyHuman only
  openCount        Int @default(0)                // likelyHuman only
  clickCount       Int @default(0)                // likelyHuman only

  @@unique([campaignId, userId])
  @@index([campaignId, state])
  @@index([userId, createdAt])                    // the soft-bounce look-back (§6.4)
  @@index([subscriberId])
  @@index([providerMessageId])
  @@map("newsletter_deliveries")
}

// Plus, in the migration as raw SQL, because Prisma cannot express a partial index:
//
//   CREATE UNIQUE INDEX "newsletter_deliveries_campaign_email_key"
//     ON "newsletter_deliveries" ("campaignId", "email") WHERE "state" <> 'skipped';
//
// One address gets at most one mail per campaign; skipped rows may share it.
// Precedent: "articles_slug_key" in migration 20241126132733_migrate_articles_and_pages_to_leave_revision_history,
// which is not declared in schema.prisma either. Check that later generated migrations do not drop it.

model NewsletterLink {
  id       String @id @default(dbgenerated("uuidv7()"))
  campaignId String                   // onDelete: Cascade
  position   Int
  url        String                   // absolute http(s), validated at compile time (§6.6)
  label      String?                  // link text, for the report

  @@unique([campaignId, position])
  @@map("newsletter_links")
}

enum NewsletterEventType {
  open click unsubscribe                              // our endpoints
  delivered softBounce hardBounce blocked complaint   // the relay's webhook (§6.8)
}
// `likelyHuman` is the default verdict, not a proof (§6.7).
enum NewsletterEventVerdict { likelyHuman appleMpp scanner }

// Raw events, deleted when the campaign is rolled up (§6.9). Not written after that.
model NewsletterEvent {
  id              String   @id @default(dbgenerated("uuidv7()"))
  occurredAt      DateTime @default(now()) @db.Timestamptz(3) // the relay's time for webhook events
  deliveryId      String                  // onDelete: Cascade
  type            NewsletterEventType
  providerEventId String?  @unique        // webhook events only, so a retried webhook adds nothing (§6.8)
  linkPosition    Int?
  verdict         NewsletterEventVerdict? // opens and clicks only
  reasons         String[]                // the classifier rules that fired
  detail          String?                 // the relay's reason, for bounces and blocks
  ipPrefix        String?                 // /24 or /48; cleared after 30 days
  userAgent       String?                 // cleared after 30 days

  @@index([deliveryId, type])
  @@index([occurredAt])
  @@map("newsletter_events")
}

// Written when a campaign is rolled up, 90 days after its send started (§6.9). From then
// on the report reads opens and clicks from here, and every other metric still from
// the delivery rows (P13). Never updated: engagement is frozen at the roll-up.
model NewsletterCampaignStats {
  campaignId String   @id
  createdAt  DateTime @default(now()) @db.Timestamptz(3)
  engagement Json     // unique human opens, machine opens, unique clicks, and the delivered
                      // count at the roll-up, their denominator from then on (§6.9)
  perLink    Json
  perDomain  Json     // opens and clicks per recipient domain
  hourly     Json
  @@map("newsletter_campaign_stats")
}

enum NewsletterSmtpTls {
  starttls  // port 587, Brevo: secure false + requireTLS true
  implicit  // port 465: secure true
}

// The newsletter sender (P8, D7). A table of its own: the transactional mail
// provider is one row per installation by design (`.claude/rules/external-mail.md`).
model SettingNewsletterSender {
  id               String   @id
  createdAt        DateTime @default(now()) @db.Timestamptz(3)
  modifiedAt       DateTime @updatedAt @db.Timestamptz(3)
  name             String?
  smtpHost         String
  smtpPort         Int
  smtpTls          NewsletterSmtpTls    // never plaintext (§6.4)
  smtpUser         String?
  smtpPassword     String?              // encrypted like SettingMailProvider.apiKey
  fromName         String
  fromAddress      String
  replyToAddress   String?
  organisationName String               // LIST:COMPANY
  postalAddress    String               // LIST:ADDRESS / LIST:ADDRESSLINE (multi-line)
  phone            String?              // LIST:PHONE; the tag is refused while empty
  trackingBaseUrl  String?              // an origin with its scheme, no path; default HOST_URL (§6.6)
  relay            String   @default("brevo") // the relay adapter (§6.8); Brevo is the only one (D7)
  webhookSecret    String?              // encrypted
  lastWebhookAt    DateTime? @db.Timestamptz(3)
  @@map("settings.newslettersender")
}

// Merge-field definitions (D8), one set per medium (P12), read by the newsletter
// and the Mailchimp sync.
model NewsletterMergeField {
  id          String   @id @default(dbgenerated("uuidv7()"))
  createdAt   DateTime @default(now()) @db.Timestamptz(3)
  modifiedAt  DateTime @updatedAt @db.Timestamptz(3)
  tag         String   @unique        // FNAME, without *| |*; never a system tag's name
  label       String                  // shown in the tag picker
  description String?
  expression  String                  // the sync's expression language (§3)
  fallback    String   @default("")   // newsletters only; the sync keeps «Unbekannt»
  position    Int
  @@map("newsletter_merge_fields")
}

enum NewsletterImportStatus { queued running done failed }

// One import or dry run from Mailchimp (§6.11). The job's id is the run's id,
// so a failed job that BullMQ keeps never blocks the next run.
model NewsletterImportRun {
  id          String   @id @default(dbgenerated("uuidv7()"))
  createdAt   DateTime @default(now()) @db.Timestamptz(3)
  listId      String                  // onDelete: Cascade
  dryRun      Boolean
  rampCount   Int?                    // a ramp step taken after the import (§6.11)
  rollBack    Boolean  @default(false) // going back to Mailchimp instead of an import (§6.11)
  status      NewsletterImportStatus @default(queued)
  counts      Json?                   // per status and conflict case, as the dry run reports them
  error       String?
  createdById String?
  finishedAt  DateTime? @db.Timestamptz(3)
  @@index([listId, createdAt])
  @@map("newsletter_import_runs")
}

// Plus, as raw SQL: one open run per list.
//
//   CREATE UNIQUE INDEX "newsletter_import_runs_open_key"
//     ON "newsletter_import_runs" ("listId") WHERE "status" IN ('queued', 'running');
```

PR #3096 also gets, for the move off Mailchimp (§6.11):

- `NewsletterList.mailchimpInterestId String?`, plus `mailchimpInterestCategory String?` and `mailchimpInterestName String?`, unique together. These are the names an `INTERESTED` condition matches in SMTP mode (§6.2). The id alone cannot rebuild `*|INTERESTED:CATEGORY:GROUP|*`, and the names must still be there once Mailchimp is gone. Also `mailchimpInterestCategoryId String?`, which a Mailchimp segment on the group needs during the ramp (§6.11);
- `NewsletterList.mailchimpListId String?`: the Mailchimp audience the list mirrors, on the audience's list and on its interest lists. The audience webhook matches lists by it (§6.11);
- `NewsletterList.mailchimpRampTag String?`: the list's tag in Mailchimp, `wepublish-smtp-<list slug>` with the slug as it was at the first ramp step. That step stores it, and nothing changes it after (§6.11);
- `NewsletterList.lastImportAt DateTime?`;
- `NewsletterList.rampState NewsletterRampState @default(smtp)`, which says who sends the list (§6.11). Every send path checks it:
  - `mailchimp`: Mailchimp alone, before the first ramp step and after going back;
  - `ramping`: both channels, SMTP to ramped readers only;
  - `rollingBack`: nobody, while going back runs or after it failed;
  - `smtp`: SMTP alone. This is the default, for a list made here;
- `NewsletterList.rampRolledBackAt DateTime?`: when going back last finished. No counterpart goes out for an SMTP campaign that started before it (§6.11);
- `NewsletterSubscriber.rampedAt DateTime?` and `rampTaggedAt DateTime?`;
- `NewsletterSubscriber.mailchimpInterestSeen Boolean @default(false)`: Mailchimp had the reader in this list's interest group at the last import (§6.11);
- `import` as a value of `NewsletterSubscriberSource`.

## 6. Workstreams

### 6.1 Subscriber lists: land PR #3096

The PR branched from master on 2026-09-30, and master has moved a lot since.

- **Rebase it.** The API side carries over mostly unchanged; switch its ids from `gen_random_uuid()` to `uuidv7()`.
- **Rewrite its editor views.** They use rsuite, which master no longer has. Rebuild them on MUI and `libs/form` ([README](libs/form/README.md)); secret fields need `.meta({ secret: true })`.
- **Gate it.** Put it behind a feature flag, e.g. `newsletter-lists`, because it changes the website's profile page.
- **Check its website parts on both stacks.** The profile section, the list component and the double opt-in confirmation have to work on the Next.js tenants and on the TanStack Start ones (read `.claude/docs/tanstack-start-migration.md` first).
- **Add what sending needs:**
  - the token unsubscribe from §6.8 (the PR only has the authenticated `unsubscribeFromNewsletterList`);
  - the fields and the `import` source listed at the end of §5;
  - keep the PR's `NewsletterList.slug` (unique) and `description` (branch `feat/int-newsletter-integration`). `LIST:DESCRIPTION` reads the description (§6.2). `List-Id` and `Feedback-ID` use the slug (§6.4), so it cannot change once a campaign of the list has started: mail filters and Postmaster Tools key on it. The ramp tag is derived from the slug too, but tagging comes before the first send, so the tag is stored on the list when the ramp begins (`mailchimpRampTag`, §6.11) and a later slug change cannot touch it.

### 6.2 Merge tags

**Shared evaluator (P2).**

- Move `evaluateMergeFieldExpression`, `evaluateSingleMergeField` and the user and subscription loading out of `MailchimpSyncService` into `libs/membership/api/src/lib/merge-fields/` (name to agree). It needs:
  - a pure `evaluateMergeField(expression, context)`;
  - a batch loader `loadMergeContexts(userIds)`, returning `Map<userId, UserAndSubscriptions>`, for the sync and for `previewNewsletterCampaign`;
  - a single-user variant for the mail job.
- The sync calls the new module. Its specs (`mailchimp-sync.service.spec.ts`) have to stay green **without edits**: that is the proof that both channels see the same data.
  - They check `FNAME` only as «Jane». So before the move, add specs for an empty first name, an empty name and `user.firstName|user.name`. They pass on today's code: they pin the behaviour, they do not drive it.
- **Then, as a separate step, the sync reads its mappings from `newsletter_merge_fields`** (D8) instead of its settings row.
  - The migration copies the mappings of the medium's one sync configuration, in their order. A mapping has only `tag` and `expression`, so each row gets the tag as its `label`, no `description`, the fallback `''` and its index as `position`. Labels and fallbacks are then set on the definitions page (§6.10, and §6.11 step 3).
  - It refuses to run on duplicate tags too, naming them: `tag` is unique.
  - It refuses to run where `settings.syncprovider` has more than one row (P12): `RAISE EXCEPTION`, naming the rows. A second row's mappings, or its empty list, would otherwise change what that audience receives without anyone noticing. M0 makes sure no medium reaches this.
  - That step may change where the specs' fixtures put the mappings, never an expected value.
  - The column `mailchimp_mergeFieldMappings` stays until a follow-up migration drops it.
  - The sync integration's mapping form gives way to the definitions page (§6.10).
- Newsletters need a fallback per field. «Unbekannt» suits a Mailchimp column but reads wrong in «Hallo \*|FNAME|\*». The fallback lives on the definition row (D8); the sync keeps «Unbekannt».
  - Today `user.firstName` and `user.name` return «Unbekannt» when empty, inside `evaluateSingleMergeField` (`mailchimp-sync.service.ts`). A newsletter field would then never reach its fallback, and a pipe never reaches its next expression.
  - So the empty value becomes an option of the evaluator, applied per single expression: the sync passes «Unbekannt», the newsletter `''`. A field whose expression gives `''` renders its fallback.
  - The sync keeps its results exactly, including today's quirk: `user.firstName|user.name` never reaches `user.name`, because «Unbekannt» is not empty. In a newsletter the same expression falls through to `user.name`.

**Interpreter (P1).** It lives in `libs/newsletter/email` as pure TypeScript without React, so the API and specs can use it. It accepts exactly what the renderer and `conditionTags` emit:

- `*|NAME|*`: the value of a field or system tag, written for its context (below). `NAME` matches `MERGE_TAG_NAME_SOURCE`.
- `*|HTML:NAME|*`: HTML that a system tag produces (`HTML:LIST_ADDRESS_HTML`). Merge fields have no `HTML:` form.
- `*|IF:NAME=VALUE|*` and `*|IF:NAME!=VALUE|*`, then `*|ELSE:|*` (optional) and `*|END:IF|*`. The comparison is exact string equality; say so in the editor's condition help.
- `*|IFNOT:NAME|*` … `*|END:IF|*`: used by the footer with `ARCHIVE_PAGE`, which is true only on the web version.
- `*|INTERESTED:CATEGORY:GROUP|*` … `*|END:INTERESTED|*`, including the "is not" form with an empty first branch, `*|INTERESTED:…|**|ELSE:|*`.
  - In SMTP mode the pair names a list through `NewsletterList.mailchimpInterestCategory` and `mailchimpInterestName` (§5).
  - Validation refuses a pair that no list carries.
- `*|INLIST:<list>|*` … `*|END:INLIST|*`, with the same "is not" form: the `list` condition (below).
- `*|WEP:…|*`: internal tags the compiler inserts (tracking links, pixel, unsubscribe URL). They never reach the editor.

How it works:

- `compile(html, text)` tokenises once per campaign into text, tag and conditional nodes. It throws on anything unbalanced or unknown, and marks each tag with its context. `render(compiled, scope)` walks the nodes per recipient using string operations, about a millisecond per mail. React runs once per campaign.
- A tag that is a link's whole `href` (the picker inserts `kind: 'url'` tags that way) must resolve to an `http`, `https` or `mailto` URL at send time.
  - Anything else drops the link, keeps its text, and is logged. Examples: an empty value, or a `javascript:` URL that came from user data or a `static:` expression.
- The definitions are part of the snapshot (`mergeScope`, §5). A definition edited or deleted after the compile changes nothing in the send or its web version.

**Rendering contexts.** A value is written for the place it stands in:

| Context | Where | Field and system values | `HTML:` tags |
| --- | --- | --- | --- |
| HTML text | the HTML part, outside tags | HTML-escaped | inserted as HTML |
| HTML attribute | an attribute value such as `href` | escaped for the attribute; a whole `href` must be a valid URL (above) | refused by validation |
| plain text | the text part | as they are, no entities; control characters other than line breaks removed | their text form, e.g. the postal address as lines |
| subject | the subject | CR, LF and other control characters removed, so no header injection is possible; not escaped (nodemailer encodes the header) | refused by validation |

The text part is converted from the compiled HTML (§6.4). The converter decodes the HTML's own entities, and merge values are inserted only afterwards, in the plain-text context. So a «Müller & Co» never reaches a text body as `Müller &amp; Co`.

**The web version's scope** (the website's issue page, P5) has no recipient:

- fields render their fallback, and `IF` conditions compare that fallback;
- `INTERESTED` and `INLIST` count as "not a member", so their «ist nicht» branch shows;
- `ARCHIVE_PAGE` is true, and `EMAIL` is empty;
- `WEP:LINK` is the stored URL, untracked, and there is no pixel and no honeypot;
- links whose `href` is `UNSUB` or `UPDATE_PROFILE` lose the `href` and keep their text.

The web version can therefore differ from a mailed issue that used personal conditions. The report says so next to its link.

The prepare job renders the web version once, with the snapshot's definitions and values, and stores it as `webHtml`. The `newsletterWebVersion` query serves that and renders nothing itself once the campaign is compiled (§6.5).

**System tags in SMTP mode.** Every entry of `SYSTEM_MERGE_TAGS`, and the footer's `ARCHIVE_PAGE`:

| Tag | Value |
| --- | --- |
| `UNSUB` | the delivery's unsubscribe page on the website (`/newsletter/unsubscribe/<token>`); in test mails `/newsletter/unsubscribe/test` (P4) |
| `ARCHIVE` | the campaign's web version on the website (`/newsletter/issue/<token>`) |
| `UPDATE_PROFILE` | the newsletter section of the website profile |
| `HTML:LIST_ADDRESS_HTML` | the sender's `postalAddress`, escaped, its lines joined with `<br>`; no vCard link |
| `LIST:ADDRESS` | `postalAddress`, its lines joined with line breaks |
| `LIST:ADDRESSLINE` | `postalAddress` on one line, its lines joined with «, » |
| `LIST:COMPANY` | the sender's `organisationName` |
| `LIST:PHONE` | the sender's `phone`; refused while empty |
| `ABUSE_EMAIL` | the sender's `replyToAddress`, else its `fromAddress` |
| `LIST:NAME` | the list's name |
| `LIST:DESCRIPTION` | the list's `description` (§6.1); refused while empty |
| `LIST:URL` | the medium's website (`WEBSITE_URL`) |
| `EMAIL` | the recipient's address |
| `CURRENT_YEAR` | the year at send time, in Europe/Zurich |
| `ARCHIVE_PAGE` | false in a mail, true on the web version |
| `LIST:SUBSCRIBE` | refused: there is no hosted sign-up page until the website block (§6.11, step 5) |
| `REWARDS`, `FORWARD`, `ABOUT_LIST`, `LIST:UID`, `LIST:ADDRESS_VCARD`, `LIST:ADDRESS_VCARD_HREF` | refused: no equivalent |

The picker hides refused tags in SMTP campaigns, and validation refuses them. A spec walks `SYSTEM_MERGE_TAGS` and fails on any tag this table does not name, so a tag added there later needs a decision here.

The sender's and the list's values in this table are read once, by the prepare job, into `mergeScope` (§5). An edit to the sender or the list during a send leaves its remaining mails and its web version as they were. The SMTP login is not part of it: fixing it is what a resume after a sender failure relies on.

**Conditions.** A new `kind: 'list'` (the reader is subscribed to list X) sits beside `field` and `interest`, in SMTP campaigns only (P15).

- `conditionTags` emits it as `*|INLIST:<list>|*` … `*|END:INLIST|*`, and «ist nicht» with the empty first branch and `*|ELSE:|*`, as for `INTERESTED`.
- `<list>` is the list id as 32 upper-case hex digits, so it fits `MERGE_TAG_NAME_SOURCE` (`[A-Z0-9_:]+`) unchanged.
- `parseDocument` (`libs/newsletter/api/src/lib/parse.ts`) validates it; the value is the list id.
- Mailchimp cannot evaluate it, so the Mailchimp channel's `publish` refuses a document with a `list` condition. An issue that goes out through both channels during a ramp uses `interest` conditions; SMTP maps them to lists by name (above).
- After the ramp, the picker offers lists instead of Mailchimp groups for SMTP campaigns. Existing `interest` conditions keep working as long as their lists keep the names.

**Validation before a send** works like `missingRequiredFooterTags` and refuses the send on:

- an unknown tag;
- an unbalanced condition;
- a tag refused in SMTP mode (table above), or in its context (`HTML:` outside HTML text, any `HTML:` in the subject);
- an `INTERESTED` pair or an `INLIST` list that matches no list;
- a link the classifier of §6.6 refuses, such as a relative path or `javascript:`;
- a missing `UNSUB`.

Its messages are German, like the existing `PublishError`s.

**Editor:**

- For SMTP campaigns the picker reads `newsletter_merge_fields` (D8), with labels and descriptions, instead of calling Mailchimp.
- A «Vorschau als …» user picker in the preview calls `previewNewsletterCampaign(id, userId)`, which renders with that user's real values.
  - In an SMTP campaign the list tags come from the campaign's list; without one, the preview asks for it («Wähle zuerst eine Liste»).
  - In a Mailchimp campaign it resolves the merge fields only and leaves the system tags as they are: Mailchimp fills them.
  - The picker searches through the existing `users` query, which needs `CanGetUsers`.
  - The preview shows one person's data, so it needs `CanGetUser` as well as `CanGetNewsletterCampaigns` (`@Permissions(a, b)` requires both).
  - The editor shows the picker only with all three permissions.
- The publish report gains the validation result.

### 6.3 Queue module

- **Packages.** Add `@nestjs/bullmq` (12.x accepts `bullmq` ^6), `bullmq` (6.7.x) and `ioredis` to the catalog in `pnpm-workspace.yaml` and to `apps/api-example/package.json`.
  - `ioredis` must be listed explicitly: BullMQ loads it lazily with `require('ioredis')` (`redis-connection.js`), so the bundle never names it. This is the "optional peers" entry in `.claude/rules/gotchas-api.md`.
  - `docker/check-runtime-deps.js` accepts it, because `bullmq` declares it as a peer.
- **`NewsletterQueueModule.register()`** in `libs/newsletter/api`.
  - It returns an empty module when `NEWSLETTER_QUEUE_REDIS_URL` is unset, so the API boots for media without it, on review environments (D11), and locally without the container.
  - It registers `BullModule.forRoot` with the URL and `prefix: NEWSLETTER_QUEUE_PREFIX` (D12), and refuses to boot when the URL is set without a prefix, without a `NEWSLETTER_TRACKING_SECRET` of at least 32 bytes, or with a `NEWSLETTER_SEND_RATE_PER_HOUR` that is not a positive integer (§7). An unsubscribe link must never be minted without a key, and a rate of 0 would hold every mail forever. Four queues: `newsletter-prepare`, `newsletter-mail` (rate-limited), `newsletter-evidence` (no limiter, so evidence never takes send capacity) and `newsletter-import` (concurrency 1, so a long import never holds a prepare job, §6.11).
- **`newsletterSmtpAvailable: Boolean!`** is true when the feature `newsletter-smtp` is on, the queue is configured and a sender exists. It follows the `letterChannelAvailable` pattern (`.claude/rules/external-letters.md`):
  - every send mutation refuses otherwise;
  - the editor asks through one hook, only while the feature is on.
- **`newsletter-mail` worker options:**
  - `concurrency: 5`;
  - `limiter: { max: 1, duration: Math.ceil(3_600_000 / NEWSLETTER_SEND_RATE_PER_HOUR) }`: one mail every 3.6 s at 1000 an hour. The mails are spread evenly over the hour, so they come out the same whether Brevo counts by the clock hour or a rolling window. `max: 1000, duration: 3_600_000` would send the hour's mails in a burst and then wait. The limiter is global across replicas because it is stored in Redis.
- **Job options** of the mail, prepare and evidence jobs (the import keeps its result in Postgres, §6.11):
  - `attempts: 5`, `backoff: { type: 'exponential', delay: 30_000 }`. A mail job is retried only when the relay certainly did not take the message (P11, §6.4);
  - `removeOnComplete: true`, `removeOnFail: { age: 7 * 24 * 3600 }`;
  - `jobId` is the delivery id; the prepare job's is `prepare:<campaignId>:<sendGeneration>`, the evidence job's `evidence:<deliveryId>`. With the generation in it, a failed prepare job, which is kept for 7 days, never blocks a new schedule.
  - Payloads carry ids only. A queued mail costs about 1 KB, so a 50k send holds about 50 MB while it drains.
- **Processors must not be request-scoped.** Nothing that `@PrimeDataLoader` turns request-scoped (e.g. `SettingsService`) may be injected; read through Prisma instead (gotchas-api, "A service with `@PrimeDataLoader`…"). Extend the scope check in `apps/api-example/src/nestapp/app.module.boot.spec.ts` to cover `@Processor` classes.
- **Where workers run.** In the API pods. `main.ts` already calls `enableShutdownHooks()`, so workers close on deploy and a running job finishes or is taken over after `lockDuration`. A separate worker Deployment from the same image can come later if needed.
- **Health.** An indicator in `libs/health/api`, next to `dragonfly.health.ts`, reported by `/health` but ignored by pod probes, as for Dragonfly.
- **Errors.** Worker `error` and `failed` events (Redis unreachable, a job that used up its attempts) go to the logger and Sentry. The prepare worker's `failed` event also moves its campaign to `failed` (§6.4).

### 6.4 Sending

**The campaign's states.** Every transition below is one conditional `UPDATE … WHERE "sendStatus" = <from>`, with the guard named. So two actors can never both make one. A count of 0 means someone else moved first, and the caller stops.

| From | To | Trigger | Guard | Then |
| --- | --- | --- | --- | --- |
| empty, `canceled`, `failed` | `scheduled` | `scheduleNewsletterCampaign` | `startedAt` empty (D6) | `sendGeneration + 1`; clear `sendError`, `finishedAt` and the snapshot; delete leftover rows; add `prepare:<id>:<generation>`, delayed to `scheduledAt` |
| `scheduled` | `preparing` | the prepare job starts | generation matches | compile, resolve the audience |
| `preparing` | `sending` | the prepare job's last write | generation matches | set `startedAt` and `totalCount`; add the mail jobs; completion check |
| `preparing` | `failed` | the prepare job fails for good | generation matches | set `sendError`; the rows stay until the next schedule deletes them |
| `scheduled`, `preparing` | `canceled` | `cancelNewsletterCampaign` | `startedAt` empty | remove the prepare job if it is still waiting; delete the rows; clear the snapshot |
| `sending` | `paused` | `pauseNewsletterCampaign`, or a sender failure in a mail job | — | mails in flight finish; nothing new is claimed |
| `paused` | `sending` | `resumeNewsletterCampaign` | — | clear `sendError`; recovery; completion check |
| `sending`, `paused` | `canceled` | `cancelNewsletterCampaign` | `startedAt` set | `pending` rows become `skipped` with `canceled`; recovery; completion check. A mail in flight settles its own row (mail job, step 8) |
| `sending` | `sent` | completion check | no `pending` or `sending` row | set `finishedAt` |
| `canceled` | `canceled` | completion check | `startedAt` set, `finishedAt` empty, no `pending` or `sending` row | set `finishedAt` |

- `sent` and a started `canceled` are final.
- `failed` and an unstarted `canceled` lead only back to `scheduled`.
- Pause applies to `sending` only. A campaign that is `scheduled` or `preparing` is cancelled and scheduled again instead.
- `stalled` and `overdue` are not states. They are the derived `sendAlert` (below), and resume is their recovery.

**Concurrency rule.** Writes that depend on the status lock the campaign row `FOR SHARE` and check status and generation again:

- the prepare job writes each page of rows, and its final transition, in a transaction that does this first;
- a mail job claims its row in a short transaction that does the same: `SELECT "sendStatus" FROM newsletter_campaigns WHERE id = $1 FOR SHARE`, then the conditional `UPDATE` of its row, only if the status is `sending`;
- a mail job that gives its row back after a failure does it in such a transaction too, and acts on the status it reads (mail job, step 8);
- an open, a click or a webhook event reads `rolledUpAt` this way before it writes its raw event and recomputes the counters (§6.9);
- `scheduleNewsletterCampaign`, the prepare job's first step, `duplicateForRamp` and a ramp counterpart's publish also lock the campaign's list row `FOR SHARE` and check its `rampState`. A counterpart's publish keeps that lock through its Mailchimp calls, until it has stored `mailchimpCampaignId` (§6.11). Going back to Mailchimp changes the state with an exclusive lock (§6.11). So any of these that is in flight either commits before the state changes, or sees the new state.

The control mutations update the campaign row, which takes an exclusive lock. A pause or cancel waits for the write in flight, and every write after it sees the new status. So a cancel during the prepare cannot be overwritten by its last step, and no row is claimed once a pause has committed. The roll-up sets `rolledUpAt` the same way, so no event lands after it. Shared locks do not block each other, so opens and claims never wait for one another.

**The completion check** is one function. It counts the campaign's `pending` and `sending` rows (index on `campaignId, state`). At zero it applies the last two rows of the table. Its callers:

- every mail job that leaves its row in a final state, *after* its own update, so the last one always sees zero;
- the prepare job, right after `preparing → sending`. A campaign without recipients (an empty list, or everyone skipped) is then `sent` at once;
- resume and cancel. A campaign whose last mail finished while it was paused completes on resume, instead of waiting for a job that will never come.

The updates are conditional, so concurrent checks are harmless.

**Recovery of stranded rows** is run by resume and by cancel. It looks for `sending` rows whose `modifiedAt` is older than 5 minutes, well past BullMQ's lock and stall interval.

- If the row's job is missing, failed or completed (`Queue.getJob(deliveryId)`), no live worker holds it. The row becomes `unknown`: it may have gone out (P11). Its `modifiedAt`, the time of its claim, becomes its `sentAt`.
- If the job still exists, the row is left to it. If that worker died, BullMQ's stall check reruns the job, which settles the row itself (mail job, step 2).

**Lost Redis data** (an instance rebuilt or flushed) is the one case BullMQ cannot report. It is detected when a campaign is read, not by a periodic job. `NewsletterCampaign.sendAlert` (GraphQL only, enum `NewsletterSendAlert`, null when all is well) is derived and never stored:

- `stalled`: the campaign is `preparing` or `sending`, neither it nor any of its rows changed for 10 minutes, and the queue holds no live job for it. For `preparing` that is the prepare job of its generation; for `sending`, the job of its oldest unfinished row.
- `overdue`: the campaign is `scheduled`, more than 10 minutes past `scheduledAt`, and its prepare job is missing or failed.

The job lookups keep a long queue from reading as stalled: the campaigns of a medium share one limiter, so a second one may wait for hours with nothing wrong. The alert shows in the editor with the resume button, and in the dashboard's «Mitteilungen» like a failed night job (check how that feed is built).

Resume as recovery:

- `sending` (`stalled`): recovery of stranded rows, then a job for every `pending` row (`addBulk`, chunks of 1000), then the completion check. A job that still exists keeps its id and is not doubled.
- `scheduled` (`overdue`) or `preparing` (`stalled`): remove a failed prepare job of the current generation, then add it again. The prepare job continues where it stopped.

**Prepare job** (`prepare:<campaignId>:<generation>`). It is idempotent: a rerun continues where the last run stopped. It returns at once when its generation is no longer the campaign's, or when the campaign was cancelled meanwhile.

1. `scheduled → preparing`, only while the channel is `smtp`. That is a backstop: the channel cannot change once the campaign is scheduled (Controls, below).
   - Only while the list's `rampState` is `ramping` or `smtp` too, read under the list lock (concurrency rule). Otherwise the campaign fails with `sendError` («Liste wird über Mailchimp versandt»). The schedule checked this as well, but the list can change after it.
   - If the campaign is `preparing` already (a retried job), go on.
   - If it is `sending`, the last run died after step 4: skip to step 5.
   - Otherwise return.
2. Compile the snapshot if `compiledAt` is null:
   - render through `NewsletterRenderService` (refuse if articles are missing, as `publish` does);
   - validate and store the links, rewrite them, and insert the pixel and honeypot (§6.6, §6.7);
   - run the merge validation (§6.2);
   - render the text part from the compiled HTML, *after* the link rewriting, so its links are tracked too.
     - The converter (e.g. `html-to-text`) is a new runtime dependency: add it to the catalog and `apps/api-example/package.json`.
     - It must leave `*|…|*` tags intact. Switch off word wrapping, so it cannot split one;
   - render the web version from the compiled HTML with the web scope (`webHtml`), and read the definitions and the sender's and list's values into `mergeScope` (§6.2);
   - store all of it in one transaction under the campaign lock (concurrency rule): delete any links an earlier attempt left, insert the new set, and write `html`, `text`, `webHtml`, `mergeScope` and `compiledAt`. A retry after a crash then finds either no snapshot or a whole one, never links without HTML or the reverse.
3. Resolve the audience in pages of 1000 (keyset on user id), each page in its own locked transaction (concurrency rule).
   - The audience is the `NewsletterSubscriber` rows of the campaign's list that are confirmed and not unsubscribed, whose user is active, has an address and passes `isEligibleForNewsletterList`.
   - While the list is `ramping`, only ramped subscribers count (`rampedAt`, §6.11).

   Per page:
   1. Some users get a `skipped` row with the reason, so the report can say «312 übersprungen: Adresse unzustellbar»:
      - the address is `dead` in `UserEmailQuality`;
      - the address matches a placeholder pattern;
      - the last three newsletter mails sent to the user's current address soft-bounced without a `delivered`, the latest less than 30 days ago (`repeatedSoftBounce`, §6.8).
   2. Everyone else gets a `pending` row (lowercased address, `subscriberId`) through `createMany({ skipDuplicates: true })`. That is `ON CONFLICT DO NOTHING` without a target, so it gives way to both unique indexes: the one per user and the partial one per address (§5).
   3. Users of the page who still have no row lost their address to an earlier user (the lowest user id wins). They get a `skipped` row with `duplicateAddress`.
4. `preparing → sending`, setting `startedAt` and `totalCount`, under the same lock. A count of 0 means the campaign was cancelled meanwhile: return.
5. Add a mail job for every `pending` row (`addBulk`, chunks of 1000).
   - This comes after step 4 on purpose. Jobs added earlier would find the campaign not `sending` and return, and their rows would wait for nothing.
6. Completion check.

**Terminal prepare failure.**

- Errors a retry cannot fix are thrown as `UnrecoverableError`: a validation error or missing articles. On those, and on the last attempt of any other error, the processor moves the campaign `preparing → failed` with `sendError`, then rethrows.
- The worker's `failed` event does the same as a backstop. It covers a job that fails without the processor running, for example one that stalled more often than `maxStalledCount` allows.
- A prepare that died with its worker and never came back reads as `stalled`.

**Mail job** (job id: the delivery id). Invariant: a row is `pending` only while its job is waiting or delayed, was consumed while the campaign was not `sending`, or was lost. Adding a job for a `pending` row is therefore always safe: the claim decides.

1. Load the delivery fresh. Load the campaign's snapshot and links from a per-process cache (about 1 minute).
   - Only the snapshot is cached, and it never changes once `compiledAt` is set.
   - The status is never cached: the claim reads it.
2. If the row is `sent`, `failed`, `skipped` or `unknown`, run the completion check and return.
   - A worker may have died after settling the row and before its own check. If that row was the last, no other job would ever complete the campaign: a `sending` one would wait for the `stalled` alert, and a started `canceled` one would never get its `finishedAt`, since no alert covers it.
   - If it is `sending`, this is a rerun after a stalled worker, and the mail may already have gone out: `sending → unknown` with its `modifiedAt` (the claim) as `sentAt`, completion check, return.
   - This comes before any look at the campaign, so the rows of a paused or cancelled campaign are settled too.
3. Claim the row: `pending → sending` with `attempts + 1`, only while the campaign is `sending`, under its row lock (concurrency rule).
   - A count of 0 means claimed elsewhere, and a status of `paused` means the resume will add a job again: return, and the row stays as it is.
   - A status of `canceled` turns the `pending` row into `skipped` with `canceled`, then runs the completion check. Step 8 already leaves no such row behind; this keeps any other path from stranding one.
4. Check again, with fresh reads, what may have changed since the prepare job. Each case ends the row as `skipped` with the reason given, then runs the completion check:
   - the subscriber row is gone, unconfirmed or unsubscribed: `unsubscribedMeanwhile`;
   - the user is no longer active: `userInactive`;
   - the user is no longer eligible for the list: `notEligible`. This uses `isEligibleForNewsletterList` on the subscriptions that step 5 loads for the merge scope anyway;
   - the address turned dead or is a placeholder now: `deadAddress`, `placeholderAddress`;
   - the user has no address any more: `noAddress`;
   - the user changed their address: write the new one to the row and send there. If another recipient of the campaign already has it, the partial unique index refuses the update: `duplicateAddress`.
5. Load the merge scope and render the subject, HTML and text (§6.2).
6. Send through the process's nodemailer pool (P8) with the headers below. The time the send call starts becomes `sentAt`, on success and on an unknown outcome alike: the classifier's time rule needs it for both (§6.7).
7. On success, move the row from `sending` to `sent`. Accept `unknown` as the starting state too, in case recovery got there first.
   - Set `sentAt` (step 6) and `providerMessageId`: the message id Brevo's events will carry. It comes from Brevo's SMTP answer, or is our own Message-ID if Brevo keeps it (§6.8).
   - Then run the completion check.
8. On failure, act on what the error proves (P11). nodemailer's error carries the reply's `responseCode` and the SMTP `command` it answered. A fake SMTP server (`smtp-server`, dev dependency) refuses or drops the connection at every step, and specs pin which error shape each step produces (§10).
   - **Giving the row back.** The first three classes below hand the row back for a later attempt. That happens in a short transaction that locks the campaign row first (concurrency rule) and acts on the status it reads:
     - `sending`: the row goes back to `pending`, and the class's own step follows (rate limit, pause or retry);
     - `paused`: the row goes back to `pending`, and the job ends without a retry. The resume adds its job again;
     - `canceled`: the row becomes `skipped` with `canceled`, the completion check runs, and the job ends without a retry. Without this the row would stay `pending` for good: the cancel's own completion check ran while the row was still `sending`, so the campaign would never get its `finishedAt`.
   - **Throttled:** a 421 or 451 reply, or the relay's rate answer. A reply means the relay did not take the message.
     - Give the row back. While the campaign is `sending`, call `await this.worker.rateLimit(60_000)` and `throw Worker.RateLimitError()`.
     - This pauses the whole queue and does not use up an attempt.
   - **Sender refused:** a 5xx reply to `AUTH` or `MAIL FROM`, or a TLS failure. Every other mail would fail the same way, and the list must not turn `failed` row by row.
     - Give the row back. While the campaign is `sending`, the same transaction moves it `sending → paused` with `sendError` («SMTP-Anmeldung abgelehnt: …»). The job then finishes.
     - Resume after fixing the sender settings.
   - **Not taken, temporary:** any other 4xx reply, or a connection error before the message was handed over (connect, greeting, `EHLO`, `STARTTLS`, `AUTH`, `MAIL FROM`, `RCPT TO`).
     - Give the row back. While the campaign is `sending`, rethrow, so BullMQ retries with backoff.
     - On the last attempt, a campaign still `sending` gets the row `failed` instead of `pending`, and the completion check runs.
   - **Recipient refused:** a 5xx reply to `RCPT TO` or to the end of `DATA`.
     - Mark the row `failed` with the error.
     - When the enhanced status code says the address does not exist (5.1.1, 5.1.2, 5.1.3, 5.1.10), it is a hard bounce. Set `bouncedAt` and `bounceDetail` as the webhook would (§6.8), and record `hardBounce` evidence under the key the webhook would use (`newsletter:<deliveryId>:hardBounce`), so a later webhook for the same bounce adds nothing.
     - Any other 5xx, for policy or content (5.7.x) or without an enhanced code, records no bounce and no evidence. Servers answer 550 for those too, and a good address marked dead costs more than a missed bounce.
     - Run the completion check, then throw `UnrecoverableError`.
   - **Outcome unknown:** no reply once `DATA` began. The connection closed or timed out while the message was being handed over, or before the relay answered it. The relay may have accepted it.
     - Mark the row `unknown` with the error and run the completion check. The job finishes without a retry.

**Transport.** One nodemailer pool per process, rebuilt when `SettingNewsletterSender.modifiedAt` changes: `pool: true`, `maxConnections` equal to the concurrency, `maxMessages: 100`. TLS is never optional:

- `starttls` (port 587, Brevo) is `secure: false` with `requireTLS: true`, so a server that offers no STARTTLS fails instead of receiving the mail in clear;
- `implicit` (port 465) is `secure: true`.

**Headers:**

- `From: "<fromName>" <fromAddress>`, and `Reply-To` when set.
- `List-Unsubscribe: <<trackingBaseUrl>/nl/u/<token>>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058).
- `List-Id: <list name> <<list slug>.<sending domain>>`.
- `Feedback-ID: <campaignId>:<listSlug>:<medium>:wepublish`, for Gmail's Postmaster Tools.
- `Message-ID: <<deliveryId>@<sending domain>>`, set by us, and `X-Mailin-custom: <deliveryId>` for Brevo's webhook (§6.8).

Test mails (P4) differ:

- their `List-Unsubscribe` points to the test endpoint, and their `UNSUB` to the website's test page (§6.5);
- they carry no `Feedback-ID` and no `X-Mailin-custom`;
- their subject starts with «[Test]».

SPF, DKIM and DMARC must align with the sending domain. Gmail and Yahoo require that from bulk senders, along with one-click unsubscribe and a spam rate below 0.3 %.

**Controls.** New permission `CAN_SEND_NEWSLETTER_CAMPAIGN` in `libs/permissions`, behind the feature `newsletter-smtp` in `libs/features`. A new feature key goes in `FEATURES`; follow the `@Feature` rule in gotchas-api.

- `sendNewsletterTest(campaignId, emails: [String!]!, asUserId)` (P4). Allowed at any time for an SMTP campaign with a list; test mails leave no rows. It refuses a campaign without a list, whose list tags and `List-Id` could not be filled, and a Mailchimp campaign, which has Mailchimp's own test mail. With `asUserId` it needs `CanGetUser` too, like the preview.
- `scheduleNewsletterCampaign(id, input)`. The input holds `subject`, `preheader`, `scheduledAt?`, `trackOpens?`, `trackClicks?` and `utmCampaign?`. The list is the campaign's own (§6.10), and a campaign without one is refused.
  - No `scheduledAt` means now. The tracking flags default to the medium's settings (D10). A null `utmCampaign` means no UTM parameters (§6.6).
  - `preheader` is written into the document's `preheader`, where the renderer reads it, in the same transaction.
  - Refused unless the channel is `smtp` and the first row of the table applies: `sendStatus` empty, `canceled` or `failed`, and `startedAt` empty (D6). Refused for an archived campaign too.
  - Refused while the list's `rampState` is `mailchimp` or `rollingBack` (§6.11), checked under the list lock (concurrency rule).
  - While the list is `ramping`, refused when its last import is more than 24 hours old (§6.11).
- `pauseNewsletterCampaign` and `resumeNewsletterCampaign`: the rows of the table. Resume is also the recovery for a `sendAlert` (above).
- `cancelNewsletterCampaign`: the two cancel rows of the table.
  - Before the start, the campaign can be scheduled again.
  - After the start, the cancel is final. The report shows the remaining rows as `skipped`/`canceled`, never as mails waiting forever.
  - When the campaign has a published ramp counterpart, the cancel dialog says to stop that campaign in Mailchimp too, since Mailchimp sends it, not we. The counterpart's publish refuses while its source is cancelled (§6.11).
- `updateNewsletterCampaign` refuses document changes while the campaign is `preparing`, `sending` or `paused`, and for good once `startedAt` is set (P7). A `scheduled` campaign can still be edited: its snapshot is compiled when the prepare job runs.
  - It refuses a list change in the same states as a document change.
  - It refuses title, document, list and channel changes on a ramp counterpart, and on its source while the counterpart exists (`duplicateForRamp`, below).
  - It refuses a channel change once `sendStatus` is set, and once the campaign was published to Mailchimp (`mailchimpCampaignId`). Otherwise a scheduled issue could be switched to Mailchimp, published and sent there, and still go out over SMTP. A duplicate is the way to change channel.
- `archive` refuses a campaign that is `scheduled`, `preparing`, `sending` or `paused`. A scheduled campaign would otherwise go out from the archive.
- Both check as part of their write, as the transitions do: one conditional `UPDATE … WHERE` on `sendStatus` and `startedAt`, never a read followed by a write. An edit that races the prepare job then either commits before `scheduled → preparing` and is compiled, or is refused. An archive that races a schedule either commits first, and the schedule refuses the archived campaign, or is refused.
- `duplicate` copies title, document and list, nothing else, so it stays the way to send an issue again.
- `duplicateForRamp(id)` makes, from an SMTP campaign of a ramping list, its Mailchimp counterpart (§6.11): title, document and list, channel `mailchimp`, and `rampSourceId` pointing at the SMTP campaign.
  - It needs an active source on a list that is `ramping`, and a source that is scheduled: `sendStatus` `scheduled`, `preparing`, `sending`, `paused` or `sent`. By then its subject and preheader are chosen. A source that started before the list's last rollback (`rampRolledBackAt`, §6.11) is refused too. So is any other source. All of this is checked, and the counterpart inserted, in one transaction that locks the list row `FOR SHARE` (concurrency rule).
  - **One counterpart per source.** `rampSourceId` is unique, and the mutation returns the existing counterpart instead of making a second, so a repeated call changes nothing. When two calls race, the second insert fails on the index (P2002), and that call returns the first call's counterpart.
  - **The counterpart is fixed.** `updateNewsletterCampaign` refuses changes to its title, document, list and channel, and no input sets `rampSourceId`. `duplicate` of a counterpart makes a plain campaign without it.
  - **So is the source, while its counterpart exists.** `updateNewsletterCampaign` refuses changes to its title, document, list and channel. Scheduling it again, after a cancel or a failure before the start, refuses another subject or preheader. So both campaigns carry the same issue.
  - **To correct the issue, discard the counterpart first.** `discardRampCounterpart(id)` reads the status of the counterpart's Mailchimp campaign:
    - a draft (`save`) is deleted in Mailchimp (`DELETE /campaigns/{id}`, new in `mailchimp.ts`; a 404 counts as deleted), then the counterpart's row is deleted. It finds the drafts by the stored id and by the counterpart's marker (§6.11), so it also deletes one whose id was never stored;
    - a counterpart never published only has its row deleted;
    - a Mailchimp campaign that is scheduled, sending or sent is refused, because Mailchimp's readers have that issue. The source stays as it is.

    Deleting the row frees the source for edits and a new `duplicateForRamp`.

    The discard and a counterpart's publish lock the counterpart's row `FOR UPDATE` for their whole run, Mailchimp calls included. So two publishes, or a publish and a discard, of one counterpart never interleave, and none of them leaves a second draft or one that no row tracks.
  - Archiving and unarchiving a counterpart change nothing else: it keeps `rampSourceId`, so its source stays locked and no second counterpart can be made.
- Campaigns are never hard-deleted, except a discarded ramp counterpart (above), which has no delivery rows and whose Mailchimp campaign never went out. Today there is only archive. Unsubscribe links in sent mails depend on their delivery rows, so a future delete must refuse a campaign whose `startedAt` is set.
- `NewsletterCampaign` exposes `sendStatus`, `sendAlert`, `sendError`, the schedule fields and live `deliveryCounts`.

**The Mailchimp channel.** `publish` refuses a campaign whose `channel` is `smtp`, and a document with a `list` condition (§6.2). The send mutations refuse a `mailchimp` campaign.

### 6.5 Tokens and public endpoints

All public links carry one token format:

```
token = base64url( v(1) | kind(1) | id(16) | link(2) | mac(10) )     → 30 bytes, 40 characters
kind  = 1 open · 2 click · 3 unsubscribe · 4 web version
id    = the delivery id; for kind 4 the campaign id
mac   = HMAC-SHA256(key[v], v | kind | id | link), first 10 bytes
```

- **Keys** come from `NEWSLETTER_TRACKING_SECRET`; `v` selects the key.
  - Without it the queue module refuses to boot (§6.3).
  - Rotation adds a key under a new `v`. Old keys stay valid for verification indefinitely, because an unsubscribe link must keep working.
- **The web version is per campaign.** It is the same for every reader (§6.2), so one link per campaign does, and test mails can link it too.
- **No URL in the token.** The redirect only goes to URLs stored in `newsletter_links`, so it cannot become an open redirect.
- **Controllers** live in `libs/newsletter/api` under `/nl/`. The API runs on `@nestjs/platform-node`: write status and headers on the raw response with `@Res()`, as `libs/mail/api/src/lib/mail.webhook.ts` does. Never reach the response through `req.res` (gotchas-api, "node:http has no `req.res`").
  - `GET /nl/o/:token`: a 43-byte transparent GIF with `Cache-Control: no-store, private`. The event is recorded after the response.
  - `GET /nl/c/:token`: 302 to the stored URL with `Cache-Control: no-store`.
    - The URL was validated at compile time (§6.6), and the redirect checks again that it is `http` or `https`.
    - The event is recorded after the response and never delays or fails the redirect.
    - An invalid token, often a link truncated by a mail client, goes to the medium's website rather than a 404.
    - A token with the honeypot's position (`0xFFFF`, §6.7) has no link row. It is recognised before the lookup, recorded and classified like any click, and answered with a 302 to the medium's website.
  - `POST /nl/u/:token`: the RFC 8058 one-click target (body `List-Unsubscribe=One-Click`), named in `List-Unsubscribe`. It unsubscribes (§6.8) and answers 200 with no page, since a mail client sends it, not a reader.
  - `GET /nl/u/:token`: a 303 to the website's unsubscribe page. A mail client that opens the header's URL in a browser lands there. A GET never unsubscribes, because mail scanners open every link (the same rule as login codes in gotchas-api).
  - `POST /nl/test-unsubscribe`: the `List-Unsubscribe` target in test mails (P4). It answers 200 and changes nothing.
- **Website pages** (P5), beside PR #3096's `newsletter-list` in `libs/membership/website`, wired like `confirm-email`: `createNewsletterUnsubscribePage` and `createNewsletterIssuePage` in `@wepublish/utils/website/next`, `newsletterUnsubscribeRoute` and `newsletterIssueRoute` in `@wepublish/utils/website/tanstack`, and two short route files per tenant. Only cultur has a `/newsletter` route today (its index), and nested paths do not touch it.
  - `/newsletter/unsubscribe/:token` shows the list's name and one button. Loading the page never unsubscribes. The button calls the public mutation `unsubscribeNewsletter(token)`, which does what `POST /nl/u` does (§6.8), and the page then confirms it. The query behind the page (`newsletterUnsubscribeInfo(token)`) returns the list's name and nothing personal. An invalid token shows a page explaining that the link is broken, with a link to the profile.
  - `/newsletter/unsubscribe/test` is the `UNSUB` target in test mails. It says that in the real issue this link unsubscribes, and its button changes nothing.
  - `/newsletter/issue/:token` shows the web version (§6.2) from the public query `newsletterWebVersion(token)`: generic values, `ARCHIVE_PAGE` true, original links, no tracking and no personal data. The issue is a whole HTML document with its own styles, so the page shows it in a sandboxed `iframe` (`srcdoc`) inside the medium's layout, with `<base target="_blank">` so its links leave the frame.
    - Once the campaign is compiled, the query returns the stored `webHtml`, so the page always shows what went out.
    - Before that, as for test mails before the first prepare (P4), it compiles the current document with the web scope, cached for a minute. A test mail's `ARCHIVE` link therefore shows the draft as it is now, and anyone the test mail is forwarded to can read it. The test-send dialog says so (§6.10).
    - The query stays out of the anonymous GraphQL cache (gotchas-api: anonymous answers are cached for 5 min). A draft edit or the snapshot write would otherwise need an invalidation of their own, and the page is read rarely.
  - The links in a mail point at `WEBSITE_URL` (`UrlAdapter.getWebsiteUrl()`, `libs/nest-modules/src/lib/urls/url-adapter.ts`), read into `mergeScope` by the prepare job, so the snapshot keeps the address the issue went out with.

### 6.6 Link tracking

- **At compile time** every `<a href>` is sorted into one of these:
  - `mailto:` and `tel:`: kept as they are, untracked;
  - system-tag links (`UNSUB`, `ARCHIVE`, `UPDATE_PROFILE`): kept;
  - links containing a per-recipient tag: kept, untracked, because a personal login link must not pass through redirect logs. They must resolve to a safe URL at send time (§6.2);
  - a fragment alone (`#…`): kept, untracked;
  - protocol-relative (`//host/…`): becomes `https://host/…`, then as the next case;
  - absolute `http` or `https`: a `NewsletterLink` row (position and URL, with the link text as label), and its `href` becomes `*|WEP:LINK:<position>|*`;
  - anything else refuses the send, naming the link («Link "…" ist keine vollständige Adresse»). That covers a relative path, `javascript:`, `data:`, `file:`, any other scheme, and a URL that does not parse. The renderer emits absolute URLs, so only a hand-typed link can hit this.
- **Per recipient** `WEP:LINK` becomes `<trackingBaseUrl>/nl/c/<token>`.
  - `trackingBaseUrl` is an origin with its scheme, such as `https://nl.example.ch`, without a path or a trailing slash, and every tracking URL is that plus a path.
  - It defaults to `HOST_URL`, which carries its scheme too (`http://localhost:4000` locally, `.env`), so local links work over plain HTTP.
  - The sender form accepts only `https`: RFC 8058 and Gmail want the one-click URL over HTTPS.
  - It can be set to a subdomain of the medium's own domain pointing at the API. A link domain that matches the sender helps deliverability and trust.
  - With clicks off, on the web version and in test mails, `WEP:LINK` becomes the stored URL itself, escaped for the attribute.
- **UTM parameters** are on by default and set per campaign in the send dialog. The value is prefilled with the slugified title, and switching them off stores `utmCampaign` as null.
  - The compiler appends `utm_source=newsletter&utm_medium=email&utm_campaign=<utmCampaign>` to stored URLs on the medium's website (the host of `WEBSITE_URL`). The medium's Plausible, Umami or GA can then attribute the visits.
  - Existing query parameters stay, and a link that carries its own `utm_*` keeps them.
  - Links to other sites are left alone.
- **Size.** The publish report's byte count (`newsletterReport`) has to measure what a reader receives, because Gmail clips messages over about 102 KB.
  - The compiled HTML is shorter than that: each `*|WEP:…|*` tag stands for `trackingBaseUrl`, a path and a token of always 40 characters (§6.5). So the count replaces every such tag by a URL of exactly that length, and every field by its fallback.
  - Personal values vary per reader, so the warning starts at about 95 KB.
- **Click events.** Each click is stored as an event, then the delivery's counters are recomputed from its events (§6.7).

### 6.7 Open tracking and machine-open detection

- **Pixel.** `*|WEP:OPEN|*` becomes `<trackingBaseUrl>/nl/o/<token>`, in an `<img>` 1×1 placed just before `</body>`.
- **Honeypot.** `*|WEP:HONEYPOT|*` is an invisible link (`display:none`, `aria-hidden="true"`, `tabindex="-1"`) with kind 2 and position `0xFFFF`. No human can follow it. It has no `NewsletterLink` row: `/nl/c` recognises its position before the lookup (§6.5).
- **The classifier** is a pure function `classifyHit(hit, delivery, recentEvents)` that returns a verdict (`likelyHuman`, `appleMpp` or `scanner`) and its reasons.
  - `likelyHuman` is what is left when no machine rule fires, not a proof. A pixel cannot tell a reader from a machine that hides well. The report says «wahrscheinlich menschlich»; this plan calls it human for short.

  The first matching rule wins:
  1. A `HEAD` request: `scanner`.
  2. The honeypot: `scanner`, and every other event of the same delivery within 60 seconds is reclassified as `scanner`.
  3. User agent `GoogleImageProxy` or the Yahoo proxy: `likelyHuman`. The proxy fetches when the reader opens, but caches, so only the first open is seen.
  4. An open from Apple's network (AS714) with Apple's minimal user agent: `appleMpp`.
     - Mail Privacy Protection loads images whether or not the mail is read, often within seconds of delivery. So this rule comes before the time rule, which would otherwise count it as a scanner.
     - A reader with MPP on is invisible to the pixel. Their real opens count as machine opens too, and they count as human only through a click (implied open, below).
  5. Within 60 seconds of `sentAt`: `scanner`.
  6. Three or more different links of the same delivery within 5 seconds: `scanner`, and the earlier clicks of the burst are reclassified (below).
  7. An address in a known scanner or datacenter range (Microsoft Defender Safe Links, Proofpoint, Mimecast, Barracuda): `scanner`.
  8. Otherwise: `likelyHuman`.
- **One hit at a time per delivery.** Scanners follow every link of a mail at once, so the hits of one delivery arrive concurrently. Each hit is one transaction:
  1. lock the campaign row `FOR SHARE` and read `rolledUpAt` (concurrency rule, §6.4);
  2. lock the delivery row `FOR UPDATE`;
  3. only then insert the event, classify it against the delivery's earlier events, reclassify (below) and recompute the counters.

  Without the delivery lock, three parallel clicks would each see fewer than three before them, so rule 6 would never fire. A honeypot hit could also miss a click committed beside it, and two recomputations could each count a different set of events. The lock order, campaign before delivery, is the claim's (§6.4), so the two cannot deadlock.
- **Counters are derived, never incremented.** After every event and every reclassification, one statement recomputes the delivery's engagement fields from its events:
  - `firstOpenAt`;
  - `firstHumanOpenAt`, the earliest human open or human click;
  - `firstClickAt`, `openCount`, `clickCount`.

  A delivery has a handful of events, indexed on `deliveryId, type`, so this is cheap, and a reclassification can never leave the counters wrong. It runs only until the campaign is rolled up. After that the counters are frozen and new hits are not recorded (§6.9).

  A hit on a delivery in state `unknown` first moves it to `sent` (P11): the mail evidently arrived.
- **Reclassification.** A honeypot hit turns every event of the delivery from the 60 seconds before it into `scanner`, with the reason `honeypot-burst`, and then recomputes the counters. Events in the 60 seconds after a honeypot hit are caught by rule 2 when they arrive.
  - Rule 6 does the same for the earlier clicks of its burst, with the reason `link-burst`. Otherwise the first two clicks of a scanner would stay human, and their delayed evidence (below) would be recorded.
- **The ranges** live in a maintained file in the repo, with source and date. An ASN database (MaxMind GeoLite2-ASN; check its licence) is added only if the list is not enough.
- **Calibration.** M3 starts with a week of tracked campaigns to an internal list whose raw hits are kept. Test sends carry no tracking (P4), so they cannot serve. The thresholds and Apple's user agent are then set from real data and pinned in specs.
- **Implied opens.** A human click on a delivery without a human open sets `firstHumanOpenAt`: the reader blocked images or hid them behind MPP.
- **Evidence, delayed.** `EmailQualityEvent` is append-only, so a click that is reclassified later must never reach it.
  - A human click adds `evidence:<deliveryId>` to `newsletter-evidence` with a 2-minute delay, past the 60-second honeypot window.
  - The job records `clicked` evidence through `EMAIL_QUALITY_RECORDER` (`providerEventId: newsletter:<deliveryId>:clicked`) only if the delivery still has a human click by then.
  - The job id keeps it to one job per delivery while it waits, and the recorder's deduplication on `providerEventId` covers later clicks.
  - The evidence of a click expires with the delivery's engagement data, 12 months after the send started (P14, §6.9).

  Opens never become evidence (see §3).
- **A recorder method keyed by user.** `EmailQualityRecorder` (`libs/mail/api/src/lib/email-quality-recorder.ts`) offers `recordMailSignals`, which needs a `MailLog`, and `recordAddressSignals`, which gives the evidence to every user with the address. Neither fits D9.
  - Add `recordUserSignals({ userId, email, signals, source })`. It hands them to `EmailQualityService.record()`, which already takes a user, an address and a `providerEventId`. Every piece of newsletter evidence goes through it: clicks, refusals at send time (§6.4), webhook events and unsubscribes (§6.8).
  - `email` is the delivery's `email`, the address the mail went to. Evidence that arrives after the reader changed their address then concerns the old address and leaves the new one alone.
  - Never pass the delivery id as `mailLogId`. It would compile, since that column has no foreign key, but it mixes newsletter evidence into the mail log's `[mailLogId, type]` key.
  - The source is `webhook` for relay events and `send` for refusals at send time. Clicks and unsubscribes from our endpoints need a new `EmailQualityEventSource` value (name to agree); check how the `emailEvidence` query and its warning count it.
- **Retention.** `ipPrefix` (truncated to /24 or /48) and `userAgent` are cleared 30 days after each hit by the job in §6.9 (P14).
- **Switches (D10).** With opens off, the compiler inserts no pixel. With clicks off, links stay as they are, and there is no honeypot either: the mail then carries no tracked link at all, as the privacy text promises. With opens only, the other rules (time, Apple, the ranges) classify the pixel. Bounces, complaints and unsubscribes are recorded either way.

### 6.8 Bounces, complaints, unsubscribes

**Unsubscribe**, from `POST /nl/u/:token` or one-click:

- set `unsubscribedAt` on the delivery's subscriber (`subscriberId`; if that row is gone, the user's row on the campaign's list);
- set `NewsletterDelivery.unsubscribedAt` if it is empty;
- move the delivery from `unknown` to `sent`, if it is `unknown`: the reader had the mail (P11);
- write an `unsubscribe` event, only when this request set the delivery's `unsubscribedAt`, and unless the campaign is rolled up (§6.9). A second POST writes no second event;
- record `optedOut` evidence (`newsletter:<deliveryId>:optedOut`).

It is idempotent, and it works the same before and after the roll-up, the move to `sent` included. Gmail and Yahoo require unsubscribes to take effect within 2 days; this takes effect immediately.

**Synchronous refusals** (an SMTP 5xx during the send) are handled in the mail job (§6.4).

**Asynchronous events** come from Brevo's webhook (D7), through a relay adapter and a webhook controller.

- **The adapter** lives in `libs/newsletter/api/src/lib/relay/`, chosen by `SettingNewsletterSender.relay`. Brevo is the only one; the interface leaves room for another relay. It has three methods:
  - `headers(delivery)`: `X-Mailin-custom: <deliveryId>`;
  - `verify(req)`: compares the `key` in the URL in constant time (`sameSecret`, as `brevo-mail-provider.ts` does), because Brevo signs nothing;
  - `parse(req)`: turns the payload into a list of `{ deliveryId, type, detail, occurredAt, providerEventId }`, with `deliveryId` from `X-Mailin-custom`.
- **Event types and effects.** Share Brevo's event *names* with `brevo-mail-provider.ts`, not its evidence map. There, `unsubscribed` and `blocked` mark the address dead, because Brevo then refuses every transactional mail to it. In a newsletter-only account (P10) they concern this newsletter's consent, not the inbox.

  | Brevo event | Event type | Delivery (P13) | Evidence and consent |
  | --- | --- | --- | --- |
  | `delivered` | `delivered` | `deliveredAt` | none |
  | `soft_bounce` | `softBounce` | `softBouncedAt`, `softBounceDetail` | none: Brevo retries a soft bounce itself. Three in a row skip the address (below) |
  | `hard_bounce`, `invalid_email` | `hardBounce` | `bouncedAt`, `bounceDetail` | `hardBounce` or `invalid` evidence |
  | `blocked` | `blocked` | `blockedAt`, `blockDetail`; the state stays `sent` | none: in this account a block follows an earlier bounce, complaint or unsubscribe, which already had its effect. The report lists blocked readers |
  | `spam` | `complaint` | `complainedAt` | `spamComplaint` evidence, and the reader is unsubscribed from the list |
  | `unsubscribed` | `unsubscribe` | `unsubscribedAt` | as for our own unsubscribe link (`optedOut`): the reader leaves the campaign's list. Then Brevo's block is lifted (below) |

  Opens and clicks are not subscribed in Brevo: we track them ourselves.

  **Brevo's own unsubscribe.** Brevo adds a `List-Unsubscribe` header of its own to relay mail (O8). A reader who unsubscribes through it reaches us as an `unsubscribed` event, and Brevo blocks the address for the whole account. In a newsletter account per medium (P10), that is every list of the medium, while the reader left one.
  - After the local unsubscribe, the handler lifts the block (`DELETE /v3/smtp/blockedContacts/{email}`), so the reader keeps their other lists. Our consent is per list; Brevo's block is not.
  - It lifts only a block whose reason is an unsubscribe. A block after a hard bounce or a spam complaint stays: those concern the inbox or the reader's trust, not one list.
  - If the first relay mail (M3) shows that Brevo keeps our header and adds none, no `unsubscribed` event comes, and this stays a safeguard.
- **Idempotency and order.** Brevo retries a webhook it got no answer for, and events may arrive in any order. Every step is idempotent, so the handler simply runs all of them each time:
  - The raw event is inserted with `ON CONFLICT ("providerEventId") DO NOTHING`. `providerEventId` is built from Brevo's `message-id`, the event name and `ts_event`. Brevo's own `id` names the webhook, not the event (O8), so it cannot be the key.
  - The delivery's outcome field is set with `COALESCE`: the first event of a type wins. Metrics read whether a field is set, never which came first (§6.9). A `delivered` that arrives after a `hard_bounce` changes nothing the report shows.
  - Evidence uses `newsletter:<deliveryId>:<type>` as its `providerEventId`: one piece per delivery and type, however often Brevo repeats itself. It goes through the user-keyed recorder method, with the delivery's address (§6.7).
  - An event for a delivery in state `unknown` also moves it to `sent` (P11): the relay had the mail. This holds after the roll-up too.
  - After the roll-up (§6.9) the raw event is no longer written. The delivery fields, the subscriber and the evidence still are.
- **Soft bounces.** A soft bounce is temporary by definition, and Brevo retries it on its own; we never send again.
  - It is never final in our model and never counts as a bounce.
  - The prepare job skips an address whose last three newsletter mails, on any list, were sent to that very address (rows `sent` with this `email`) and all have `softBouncedAt` and neither `deliveredAt` nor `bouncedAt` (`repeatedSoftBounce`).
    - Only `sent` rows count. A skipped row has no soft bounce, so counting it would end the skip after one campaign.
    - Only the current address counts, so a reader who replaced a full mailbox with a new address is not skipped because of the old one.
    - The skip lasts 30 days from the latest of those soft bounces. Then one mail tries again, and a fourth soft bounce starts another 30 days. One delivered mail ends it.
  - Brevo sends no `hard_bounce` when it gives up after 36 hours, and its own blocklisting after five soft bounces does not cover the relay (O8). So this rule is the only thing that takes such an address out.
- **Fallback correlation.** Brevo's events also carry a `message-id`. If `X-Mailin-custom` does not come back for relay mail (O8), correlate through `providerMessageId` (indexed). The mail job stores it from Brevo's SMTP answer, or our own `Message-ID: <<deliveryId>@<sending domain>>` if Brevo keeps it. The same test mail shows which of the two Brevo reports.
- **Brevo's own features** that compete with ours must be off for the account: its open and click tracking (Brevo confirmed it can be), and any unsubscribe footer (O8; onboarding in §8).
- **The controller** lives under `/newsletter-webhooks/:senderId?key=…`, shaped like `mail.webhook.ts`.
  - It answers 401 for a wrong key, and 200 for a payload it cannot parse or an event for an unknown delivery, which writes nothing.
  - Any other failure, such as a database that does not answer, gets 429. Brevo retries a 429 and drops the event for good on any other answer (gotchas-api, "The mail webhook answers 200 …"). Every step is idempotent (above), so a retry is safe.
  - This differs from `mail.webhook.ts` on purpose. Transactional mail has a nightly poll to fall back on; newsletters have none (below), so a 200 on a failed write would lose an unsubscribe, a complaint or a bounce for good.
  - It sets `SettingNewsletterSender.lastWebhookAt`, so the integration can warn when nothing arrives, as the mail integration does.
- **Webhooks only in v1.** A missed event stays missed. A missed `delivered` only lowers the «vom Empfänger bestätigt» figure, never a rate (§6.9). The later fallback is a poll of Brevo's `smtp/statistics/events`, which `MailLogSyncService` already uses for transactional mail.

### 6.9 Analytics

**Metric definitions**, per campaign, fixed here so that the editor, the specs and the stats rows agree.

- Outcome metrics read the delivery rows' outcome fields, which are never recomputed (P13).
- Engagement metrics read the engagement fields until the roll-up, and `NewsletterCampaignStats.engagement` after it.
- After the roll-up, the open, click-through and click-to-open rates divide by the delivered count frozen with them. A late bounce or block can then not push a rate past 100 %. The counts themselves (delivered, bounced, blocked) and the unsubscribe and complaint rates stay live, because their numerators stay live too.

The metrics:

- recipients: rows not `skipped`;
- skipped: by `skipReason`;
- sent: state `sent`;
- failed: state `failed`;
- unknown: state `unknown`. These mails may have gone out and are never retried (P11). A row with proof that its mail went out has become `sent` (P11) and counts there;
- hard-bounced: `bouncedAt` set, by the webhook or by a refusal at send time (§6.4);
- hard-bounce rate: hard-bounced ÷ recipients, read once the send has finished. Not ÷ delivered, which leaves the bounced rows out. The ramp reads it (§6.11);
- blocked: `blockedAt` set;
- soft-bounced: `softBouncedAt` set, `deliveredAt` and `bouncedAt` empty. Shown, and still counted as delivered: Brevo is retrying, or gave up silently;
- delivered: rows `sent` with neither `bouncedAt` nor `blockedAt`.
  - This is the denominator of every rate below, as Mailchimp's "successful deliveries" are.
  - It does not depend on `delivered` events, so a missed webhook cannot inflate a rate;
  - The numerators of the open, click-through, unsubscribe and complaint rates, and both terms of the click-to-open rate, count delivered rows only, so they share the denominator's population and no rate can pass 100 %;
- confirmed by the relay: `deliveredAt` set. Shown next to delivered. A large gap means webhooks are not arriving;
- unique human opens: `firstHumanOpenAt` set;
- machine opens: `firstOpenAt` set and `firstHumanOpenAt` empty (Apple MPP and scanners);
- open rate: unique human opens ÷ delivered;
- unique clicks: `firstClickAt` set;
- click-through rate: unique clicks ÷ delivered;
- click-to-open rate: unique clicks ÷ unique human opens, both on delivered rows. A human click implies a human open (§6.7), so it cannot pass 100 %;
- unsubscribe rate: `unsubscribedAt` set ÷ delivered;
- complaint rate: `complainedAt` set ÷ delivered. Show a warning above 0.1 %; Gmail's limit is 0.3 %.

**Breakdowns:**

- clicks per link (from events, human only);
- opens and clicks per hour over the first 72 hours;
- per recipient domain (bluewin.ch, gmx.ch, gmail.com …), where delivery problems show first.

After the roll-up, the breakdowns come from `NewsletterCampaignStats`, except the outcome columns per domain, which still come from the rows.

**Across campaigns:**

- the metrics per list over time;
- per subscriber (through `subscriberId`), the last human open and click within the 12 months that engagement is kept (P14). These feed later segments ("engaged in the last 90 days") and the ramp order (§6.11).

**Storage and retention** (P13, P14):

- Counts come from `COUNT(*) FILTER (…)` over the delivery rows (indexed on `campaignId, state`).
- A daily job, modelled on `libs/audit-log/api/src/lib/audit-log-retention.service.ts`:
  - clears `ipPrefix` and `userAgent` on events older than 30 days;
  - rolls up each campaign whose send started more than 90 days ago (P14), whatever its state. A campaign still paused then stays resumable; the opens and clicks of its later mails are just not recorded.
    - In one transaction, it sets `rolledUpAt`, writes `NewsletterCampaignStats` (engagement totals, per link, per domain, hourly) and deletes the campaign's raw events.
    - Setting `rolledUpAt` locks the campaign row, and every event write reads it under `FOR SHARE` first (concurrency rule, §6.4). An open that passed its check before the roll-up therefore commits before it, and is rolled up, or waits and then records nothing. A transaction around the stats and the delete alone would not stop it from landing afterwards, as an event no roll-up ever saw.
    - From then on the campaign's engagement is frozen. `/nl/o` and `/nl/c` still answer, with the pixel and the redirect, but record nothing and recompute nothing, and a late click no longer becomes evidence.
    - Unsubscribes, bounces, complaints and blocks still take full effect on the delivery, the subscriber and the evidence, so the outcome metrics still move. Only their raw event is no longer written.
  - clears the engagement fields of the delivery rows (`firstOpenAt`, `firstHumanOpenAt`, `firstClickAt`, the counts) 12 months after their campaign started;
  - at the same time, deletes the newsletter `clicked` evidence of those deliveries (`newsletter:<deliveryId>:clicked`), except the newest `clicked` evidence of each user and address. That one stays as proof that the address works, with its `providerEventId` cleared, so it no longer names the issue.
    - Deleting all of it would change verdicts: the evaluator lets the newest proof outweigh an older bounce (`evaluate-email-quality.ts`), so an address could turn `dead` again. It only ever reads the newest proof, so keeping that one leaves every level as it was.
    - Click evidence from Mailchimp campaigns and transactional mail (§3) has no such limit today. This plan does not change that, and the privacy draft must not promise it (M3).
- What stays per reader, for as long as the campaign exists: the delivery row with address, state, skip reason, send time and outcome fields.
  - It answers "did they get it?" and shows that an unsubscribe or complaint was honoured.
  - It is deleted with the reader's account (`onDelete: Cascade`).

**Editor:** see §6.10.

### 6.10 Editor (`libs/newsletter/editor`)

New forms use `libs/form`.

- **Campaign settings:** a channel switch (Mailchimp or SMTP), shown only when `newsletterSmtpAvailable`. For SMTP, the list (P3) sits next to it: test sends, the preview's list tags and scheduling need it (§6.4). It changes under the same rules as the document.
- **Send dialog:**
  - the campaign's list, with the number of recipients after filtering;
  - the subject (prefilled with the title; merge tags allowed) and the preheader (prefilled from the document, saved back into it: §6.4);
  - now or at a date and time;
  - the expected end: the start plus recipients ÷ `NEWSLETTER_SEND_RATE_PER_HOUR`. At 1000 an hour, 8,000 readers take 8 hours, and the editor has to see that before choosing the time (§12);
  - for a ramping list, the split: how many readers get the issue over SMTP, and how many through the Mailchimp counterpart, with the reminder to create, publish and schedule it;
  - tracking switches, prefilled from the medium's settings (D10);
  - UTM parameters: a switch, on by default, and the `utm_campaign` value, prefilled with the slugified title (§6.6);
  - the validation result, and a warning when the list ramps and the document has `list` conditions (P15);
  - a confirmation step with the count.
- **Test send:** up to 10 addresses, rendered as a chosen user. The dialog says that test mails carry no tracking, that their unsubscribe link does nothing, and that until the send their web-version link shows the current draft to anyone who has the mail (P4, §6.5).
- **Preview:** a «Vorschau als …» user picker, shown only with `CanGetUsers`, `CanGetUser` and `CanGetNewsletterCampaigns` (§6.2).
- **Send progress:** status, counts, the expected end at the current rate, `sendError` and `sendAlert` with their explanation, and pause, resume and cancel. A campaign waiting behind another one of the medium (one limiter, §6.3) shows a note, not an alert. Cancelling a campaign whose counterpart is published tells the editor to stop the counterpart in Mailchimp (§6.4).
- **Report tab:**
  - the metrics from §6.9, with `unknown` explained («möglicherweise zugestellt, nicht wiederholt»);
  - clicks per link drawn over the snapshot (a click map);
  - the hourly chart, the per-domain table, the skipped reasons and the blocked readers;
  - a note next to the web version link when the issue used personal conditions (§6.2).
- **Campaign list** (`newsletter-campaign-list.tsx`): new columns for send status and date, recipients, open rate and click-through rate.
- **Settings:** a newsletter sender integration form. Password and webhook secret carry `.meta({ secret: true })` (gotchas-editor, "A secret form field must carry …").
  - The tracking defaults `newsletterTrackOpens` and `newsletterTrackClicks` (D10) go on the settings page, in `libs/settings/editor/src/lib/settings.schema.ts`, under `CanUpdateSettings`, as the email-quality settings do.
- **Merge fields** (D8): a page that lists and edits `newsletter_merge_fields` (tag, label, description, expression with the sync's syntax help, fallback), under the permission that edits the sync integration today. The sync integration form links there instead of editing mappings itself.
- **Ramp** (D13), on a list while its medium moves off Mailchimp:
  - the list's `rampState` and the share already ramped;
  - the next step's size, with a dry run;
  - going back to Mailchimp (`rollBackNewsletterListRamp`), with its run's result. After a failed run, the view says that the list sends nothing until a retry finishes, and why the run failed: for example, a counterpart is still scheduled in Mailchimp;
  - the last SMTP send's complaint and hard-bounce rates.
- **Wireframes:** [canvas](https://claude.ai/artifact/AtTX8HDG9cUtDSgQSU3VST) (2026-12-14): send dialog and its confirmation, test send, send progress with its alerts, report, campaign list, the ramp view with a failed rollback, and the send dialog during a ramp. German copy, the editor's light theme, sample numbers.
- **Locales:** new keys go in `apps/editor/src/app/locales/{de,en,fr}.json`. Insert them as text; never rewrite these files with `JSON.parse`/`stringify` (PR #3096 found duplicate keys and escapes that a round trip destroys).

### 6.11 Moving a medium off Mailchimp

1. **Lists.** Create one list for the audience and one per interest group that is used as a target or condition. Each list gets its `mailchimpInterestId` and the category and group names that `INTERESTED` conditions use (§5). They are read from Mailchimp's interest categories, as `fetchInterestCategories` does. Every one of these lists also gets `mailchimpListId`, the audience's id (the sync config's `mailchimp_listId`), by which the audience webhook finds them (step 2). They start with `rampState` `mailchimp` (step 4).
2. **Import.** A mutation `importMailchimpAudience(listId, dryRun)` reuses the sync's Mailchimp client and API key.
   - It is idempotent (upsert on user and list) and **never resubscribes anyone unsubscribed locally**.
   - It finds users by address ignoring case. `User.email` is unique only with case, so two users can share an address (`duplicateAddress`, §6.4), and the email-quality lookup already matches with `mode: 'insensitive'`. The import follows three rules:
     - An unsubscribe applies to every match; consent stays per user, on each match's own rows.
     - A subscribe goes to a match that already has a row on the list, or else to the match with the lowest id, the one the prepare job sends to.
     - A contact counts as without a user (D9) only when no address matches, ignoring case. Otherwise the import would create a second user for `Jane@…`.
   - Only a real run that finished sets `NewsletterList.lastImportAt`, which allows ramp sends (step 4). A real run that fails partway keeps what it applied, since every row it wrote follows the rules below, but leaves `lastImportAt` alone. A ramp run takes its step only after its import finished.
   - The dry run reports counts per status and changes nothing: no subscriber, ramp state, tag, `mailchimpInterestSeen` or `lastImportAt`.

   What each status becomes:
   - `subscribed`: a subscriber with `confirmedAt` set to Mailchimp's opt-in time, or the import time.
   - `unsubscribed`: a subscriber with `unsubscribedAt` set. Getting this right is legally essential.
   - `cleaned`: a subscriber with `unsubscribedAt` set. The `hardBounce` evidence already exists from the nightly sync.
   - `pending`: a subscriber without `confirmedAt`.
   - Interest groups: subscriber rows on the matching lists, by the rules for interest groups below.

   **When Mailchimp and the local row disagree,** the reader's later decision wins, and an older subscribe never undoes an unsubscribe. Mailchimp's times are the member's `last_changed` and `timestamp_opt`.
   - Local `unsubscribedAt` set: kept, whatever Mailchimp says. The import never resubscribes; the reader can do that on the website.
   - Mailchimp `unsubscribed` or `cleaned`, local subscribed: unsubscribed locally with `last_changed` as `unsubscribedAt`. The exception is a local `confirmedAt` later than `last_changed`: the reader subscribed again here, through double opt-in.
   - Mailchimp `subscribed`, local still waiting for double opt-in (no `confirmedAt`): confirmed with `timestamp_opt`, because Mailchimp holds the consent.
   - Mailchimp `pending`, local confirmed: the local row stays.

   The dry run counts each of these cases.

   **Interest groups** have no status and no time of their own in Mailchimp, only a yes or no per contact, so the rules above cannot decide them. Readers keep changing them through Mailchimp's profile page until the sign-up moves to the website (step 5). The import compares Mailchimp's answer with the one it read last time, which it keeps on the subscriber row (`mailchimpInterestSeen`, §5):
   - Yes now, and no row or a row that was not seen as yes: the reader is in the group in Mailchimp. A missing row is created, confirmed like the audience row; an existing row is marked as seen. A row the reader unsubscribed here stays unsubscribed.
   - No now, on a row seen as yes: the reader left the group in Mailchimp since the last import. The row is deleted, not unsubscribed, so that adding the group again in Mailchimp later subscribes again. A row the reader unsubscribed here stays as it is.
   - No now, on a row never seen as yes: the reader joined on the website. The row stays.
   - A contact `unsubscribed` or `cleaned` in Mailchimp leaves its interest lists with the audience, by the rules above.

   So a change made in Mailchimp reaches us, a change made here survives the next import, and nobody the reader unsubscribed here is resubscribed. The dry run counts these cases too.

   **Between imports, the Mailchimp audience webhook** (`mailchimp-audience-webhook.ts`) unsubscribes the reader locally at once, so an unsubscribe in Mailchimp does not wait for the next import. Mailchimp documents no retry, so the import stays the safety net. The webhook follows the import's rules, through one function both share:
   - It acts on every local list whose `mailchimpListId` is the payload's `list_id`: the audience's list and all its interest lists, just as an unsubscribe in the import leaves the interest lists with the audience. It applies to every user whose address matches, ignoring case, as the import does. Unsubscribing only one of them would leave the address reachable through the other.
   - `unsubscribe` and `cleaned` set `unsubscribedAt` to `fired_at`. Mailchimp sends it in UTC without a zone, and the controller's `firedAt` already parses it; when it is missing, the time of receipt stands in.
   - A row already unsubscribed keeps its time.
   - A row whose `confirmedAt` is later than `fired_at` stays subscribed: the reader subscribed again here, through double opt-in, and the webhook came late.
   - The registration asks for `unsubscribe`, `cleaned` and `upemail` only, so `subscribe` and `profile` never arrive. That fits: the import never resubscribes, and interest-group changes wait for the nightly import.
   - It applies to every list with `mailchimpListId`, from the first import on, not only while the list ramps.
   - The controller lives in `libs/membership/api`, which does not import the newsletter lib. It calls the unsubscribe through an injected port, as it calls `EMAIL_QUALITY_RECORDER`.

   **Contacts without a user (D9).** Only `subscribed` ones become users; the other statuses carry no consent worth creating a person for, and are left out.
   - Each is created without a password (a random hash, as `UserService.createUser` does when none is given) and **without the account-creation mail**.
   - Names come from the audience fields whose definitions read `user.firstName` and `user.name` (D8), and stay empty when Mailchimp has none.
     - `Validator.createUser` (`libs/user/src/lib/validator.ts`) requires `name` as a string of at most 50 characters and accepts `''`. `firstName` is optional, also at most 50.
     - Longer Mailchimp values are cut to 50 characters, never inside a surrogate pair, and the dry run counts them. A long name must not fail the contact.
   - `UserService` carries `@PrimeDataLoader`, so a processor must not inject it (gotchas-api). Extract the create step (validation, lowercased address, password hash) into a function that `createUser` and the import share.
   - argon2 costs about 0.1 s per user, so the import runs as a job, and so does the dry run. They run on a queue of their own, `newsletter-import` (§6.3), so a long import never holds a prepare job.
     - Each run is a `NewsletterImportRun` row (§5), and its job's id is the run's id. The counts, of a dry run too, are stored on the row, so BullMQ's removal of finished jobs loses nothing. The editor reads them from there.
     - A list has at most one run `queued` or `running` (a partial unique index), and the mutation refuses a second. Before refusing, it marks a run `failed` whose job is missing or failed in the queue (`Queue.getJob`), so lost Redis data cannot block the list.
     - With a new id per run, a failed job that BullMQ keeps for 7 days never blocks the next run, and a real import is never taken for a waiting dry run with the same id.
   - These users have no subscription. Check whether any `/mailsend` base selects users without one: it would now reach newsletter-only readers.
3. **Merge-field definitions** are in `newsletter_merge_fields` since M1 (D8). Check that every tag the medium's issues use has a definition and a sensible fallback.
4. **Ramp-up (D13),** per list, over 2–4 weeks.
   - `rampNewsletterList(listId, count, dryRun)` starts an import run with `rampCount` set. Its job imports first, so unsubscribes made in Mailchimp since the last import are honoured, and then takes the step. The run's row holds the result.
     - It then sets `rampedAt` on the next `count` readers of the list's audience, as the prepare job defines it (§6.4): confirmed, not unsubscribed, the user active, with an address, and eligible (`isEligibleForNewsletterList`). The most recent `clicked` evidence goes first, readers without any last. The ramp view's share uses the same audience.
     - It gives them the list's tag in Mailchimp and sets `rampTaggedAt`. One tag per list, so two lists can ramp at once.
     - Before it tags anyone in Mailchimp, each step runs one statement: `UPDATE … SET "mailchimpRampTag" = COALESCE("mailchimpRampTag", 'wepublish-smtp-' || slug), "rampState" = 'ramping' WHERE id = $1 AND "rampState" IN ('mailchimp', 'ramping') RETURNING "mailchimpRampTag"`. It has three effects:
       - The first step stores the tag.
       - A step after going back starts the ramp again under the same tag. It first deletes any tag of that name that Mailchimp has again, before it tags anyone. A publish write that Mailchimp finished after its abort (above) may have recreated it, with readers who are no longer ramped.
       - A list that is `rollingBack` or `smtp` takes no step.

       A slug edit racing the first step waits for the row lock. If it lands before, the tag uses the new slug; if it lands after, it no longer matters. A first run that fails after this write keeps the name, and its retry uses it.
     - Every later step, the counterpart's publish and going back read the stored tag, never the slug. So a slug changed during the ramp cannot split the readers between two tags. Steps and rollbacks of one list never overlap: each is a run, and a list has at most one open run (§5).
     - It refuses while the medium's Mailchimp sync has no registered audience webhook (`mailchimp_webhookId`; §8, onboarding).
   - The list's `rampState` (§5) decides who sends it. The lists made in step 1 start as `mailchimp`, and the first step makes them `ramping`.
     - While the list is `ramping`, an SMTP campaign of it reaches only ramped subscribers (§6.4).
     - While it is `mailchimp` or `rollingBack`, Mailchimp sends it or nobody does. The schedule and the prepare job both refuse an SMTP campaign of it (§6.4); one would otherwise go to the whole list while Mailchimp sends the same issue. So do `duplicateForRamp` and the counterpart's publish.
   - The import must be less than 24 hours old for a send. `scheduleNewsletterCampaign` checks it, and so does the prepare job, because a send scheduled days ahead would otherwise go out on an old import. The prepare job fails with `sendError` («Import älter als 24 Stunden») and can be scheduled again after an import.
     - A nightly real import of every list with `mailchimpListId` keeps it fresh, until the medium's Mailchimp sync is switched off (step 5).
     - Between imports, the Mailchimp audience webhook unsubscribes locally at once (step 2).
   - Each issue goes out twice: as the SMTP campaign, and as its Mailchimp counterpart, made with `duplicateForRamp` (§6.4). The counterpart carries the list and `rampSourceId`; a plain duplicate on the Mailchimp channel would know neither.
     - The document may use `interest` conditions only (P15). Both channels evaluate them, and the counterpart's `publish` refuses `list` ones.
     - **The publish is serialised with going back.** It runs in one transaction that locks the list row `FOR SHARE`, then the counterpart's row `FOR UPDATE` (§6.4). Under those locks it checks the list and the source (next bullet), makes all its Mailchimp calls, and stores `mailchimpCampaignId`. Either it commits before a rollback starts, and the rollback finds the draft and discards it, or the rollback starts first, and the publish refuses before it calls Mailchimp at all.
       - **One deadline for the whole publish** (60 s). It covers tagging the stragglers, looking up the tag, creating or patching the draft, uploading the content, setting the recipients and reading the recipient count. It is one `AbortSignal.timeout`, passed to every request: `call()` in `mailchimp.ts` uses plain `fetch` and gets a `signal` parameter. When the deadline passes, the request in flight is aborted, the publish throws, and the transaction rolls back. Only then are the locks released.
       - The Prisma transaction's `timeout` is 75 s, longer than the deadline, so it never ends while a request is still open. Its default of 5 s would end it during the first calls. A Prisma timeout does not cancel the callback: the transaction would end, its locks would go, and the request would carry on.
       - An aborted request may still have reached Mailchimp, and Mailchimp has no idempotency key. Its write can still land after the locks are gone. The marker below makes such a draft findable, the rollback waits before it looks (§6.11, going back), and a new ramp clears a tag that such a write recreated (the ramp step, above).
     - **Its identity in Mailchimp.** Every Mailchimp campaign of a counterpart carries a marker in its internal title (`settings.title`, which readers never see): `<title> [wp:<counterpart id>]`. The first create call sets it, and every later settings patch writes the same title, since `settingsFor` builds it from the same fields. A campaign counts as the counterpart's only when its title is exactly that. `settingsFor` falls back to the title for an empty subject line, so the publish always passes the subject (the source's subject, or its title) and the marker never reaches readers.
       - The publish looks the marker up when the row has no `mailchimpCampaignId`. That is the case after a process died between Mailchimp's answer and the database write. It lists the audience's campaigns and compares titles.
         - The lookup sends `GET /campaigns` with `list_id`, `count=1000` and `since_create_time`, page after page by `offset`, until a page comes back short. Mailchimp's default page holds 10.
         - `since_create_time` is an hour before the counterpart's row was created. Our clock and Mailchimp's may differ, and a window that starts too late would hide the very draft a crashed publish just made. The title decides, so a wider window only means a longer list.
         - It adopts a draft it finds, instead of creating a second one, and deletes any other draft with the same marker.
         - If what it finds is scheduled, sending or sent, it stores that id and refuses.
       - The discard and the rollback find drafts the same way, so a draft whose id was never stored is still theirs to delete.
       - The marker is the identity. A campaign whose recipients exclude the tag but that carries no marker of ours is left alone: an editor may have built it.
       - **Not verified yet: what Mailchimp's Replicate does to the title.** If a copy an editor makes in Mailchimp keeps `settings.title` exactly, it carries the marker too. The publish could then adopt it, and the discard or the rollback delete it. Check this against the live API on a test audience before the lookup is built (M5). Record the answer, with its date, in `gotchas-api.md`.
         - If the copy gets a title of its own, the rules above stand.
         - If it keeps the title, a marked campaign proves nothing beyond itself, so ambiguity stops the automation. With no id stored, the publish adopts a marked draft only when it is the only marked campaign. With more than one, it refuses and names them. The discard and the rollback delete only the stored id and that single adopted draft. Any other marked campaign that is still a draft is named as a warning, and an editor decides in Mailchimp. One that is scheduled or sending fails the rollback, as every campaign using the tag does (§6.11, going back).
     - On every publish, the counterpart first checks its source. The source must still be an SMTP campaign of the same list, scheduled as `duplicateForRamp` requires (so neither cancelled nor failed). It must not have started before the list's last rollback (`rampRolledBackAt`), and the list must be `ramping`. Otherwise the publish refuses. Both campaigns are locked (§6.4), so this guards against a bug, a list that is no longer `ramping`, or an issue from before going back.
     - The draft's subject line is the source's `subject`, or its title when that is empty; the preview text is the preheader in the document. Today a draft's subject is the campaign's title (`newsletter-campaign.service.ts`).
     - The counterpart's `publish` sets the draft's recipients to the list's readers in Mailchimp, without its tag. For the audience list, that is the whole audience. For an interest list, it is Mailchimp's `Interests` condition on the group, which names the category's id (`mailchimpInterestCategoryId`, §5). In both cases a static-segment condition excludes the tag stored in `mailchimpRampTag`, found by its name. If Mailchimp has no tag of that name while the list has ramped readers, the publish refuses: without the exclusion they would get both mails.
     - Today a draft goes to the whole audience (`createDraftCampaign` in `libs/newsletter/api/src/lib/mailchimp.ts`), and `updateDraftCampaign` patches only the settings. So the recipients are set on every publish, the first and every later one.
     - A Mailchimp campaign without `rampSourceId` is published as today, to the whole audience and ramped readers included: they get no SMTP copy of it.
     - Before it sets the recipients, the counterpart's `publish` tags any ramped subscriber still without `rampTaggedAt`, so nobody gets both mails.
     - Its report shows Mailchimp's recipient count next to the ramped count. Together they must make the list.
   - Nobody joins the list here while Mailchimp sends it (P16), so every subscriber came through the import and the ramp reaches all of them.
   - Proposed steps: about 10 %, 25 %, 50 %, then everyone, one step per send. Advance only while the previous SMTP send stayed below a complaint rate of 0.1 % and a hard-bounce rate of 2 % (both as §6.9 defines them), and Google Postmaster Tools shows no drop in the domain's reputation.
   - **Going back to Mailchimp:** `rollBackNewsletterListRamp(listId)`.
     - The mutation works in one transaction. It moves `rampState` from `ramping` to `rollingBack` with a conditional update, which locks the list row. It checks that no SMTP campaign of the list is `scheduled`, `preparing`, `sending` or `paused`. Then it inserts the run (`rollBack` set, §5), so the rollback never overlaps an import or a step. If a campaign is active, the transaction rolls back and the mutation refuses.
     - Nothing slips in between, because the schedule, the prepare job, `duplicateForRamp` and the counterpart's publish all lock the list row `FOR SHARE` (§6.4). One already in flight commits first, and the check sees it, or the job's discard step sees the draft it stored. Any later one sees `rollingBack` and refuses.
     - A publish in flight can hold the list row for a while. The mutation sets `lock_timeout` (5 s) for its transaction, and refuses with «Eine Veröffentlichung läuft, bitte erneut versuchen» when it runs out.
     - From then on nothing sends. The schedule, the prepare job, `duplicateForRamp` and the counterpart's publish all refuse a list that is `rollingBack`.
     - The mutation also takes a list that is `rollingBack` already: that is the retry after a failed run. The list stays blocked until a run finishes.

     Its job is a delayed job: it starts 5 minutes after the mutation. A publish that ran out of time before the list became `rollingBack` may have a write that Mailchimp is still finishing. The wait lets that write land before the job looks. The job works in this order:
     1. It discards every ramp counterpart of the list whose Mailchimp campaign has not gone out, as `discardRampCounterpart` does (§6.4): every draft found by the stored id or by the marker is deleted in Mailchimp, then the row. After this, no draft is left that someone could still schedule in Mailchimp's own interface while its recipients exclude a tag that is about to go.
        - A counterpart that is scheduled or sending in Mailchimp fails the run, and the list stays blocked: unschedule it in Mailchimp, then retry.
        - A counterpart that Mailchimp sent stays: its readers got their only copy.
        - A campaign that has not gone out and whose recipients exclude the tag's segment, but that carries no marker of the list's counterparts, is not deleted: the exclusion is a safety check here, not the identity.
          - A draft is named in the run's result as a warning, so an editor can check it in Mailchimp.
          - One that is scheduled or sending fails the run, like a counterpart.
        - So the job never deletes the tag while any campaign that excludes it is scheduled or sending, whether it is marked, ambiguous or unmarked. Deleting the tag then would change who that campaign reaches.
     2. It unsubscribes in Mailchimp everyone who unsubscribed locally during the ramp.
     3. It deletes the tag stored in `mailchimpRampTag`, which removes it from every member in one call (`DELETE /lists/{id}/segments/{segmentId}`). A tag Mailchimp no longer has counts as deleted.
     4. In one transaction, it clears `rampTaggedAt` and `rampedAt` on all the list's subscribers, sets `rampState` to `mailchimp` and `rampRolledBackAt` to now.

     Never the other way round: local unsubscribes reach Mailchimp before anyone gets its mails again.
     - Clearing `rampTaggedAt` matters because the counterpart's publish takes it as proof that the reader has the tag. Kept after the tag is gone, it would let a later ramp skip retagging those readers, and they would get both mails.
     - Clearing `rampedAt` restarts the ramp: going back means the domain's reputation was in trouble, so a later ramp begins small again, most engaged readers first.
     - With nobody ramped and no tag, a counterpart of an issue sent over SMTP before going back would reach the whole list, and its SMTP readers would get the issue twice. That is why `duplicateForRamp` and the counterpart's publish refuse a source that started before `rampRolledBackAt`. A source that never started, one cancelled or failed before its start, can go out again after a new ramp step.
     - A run that fails partway repeats all four steps; each is safe to repeat.
     - The list keeps `mailchimpRampTag`, and a later ramp creates the tag again under that name.
5. **Afterwards:**
   - set `rampState` to `smtp`, refused while a reader of the list's audience is not ramped. The audience is the prepare job's (§6.4): confirmed, not unsubscribed, the user active, with an address, and eligible.
     - Rows outside it do not block the switch, and nobody is ramped or mailed just to allow it: unsubscribed rows (kept on purpose), pending double opt-ins, inactive users and users no longer eligible. One that enters the audience later gets SMTP mail like any new reader. A single reader needs no warm-up.
     - If an import has brought new readers since the last step, take one more step for them, then switch.
     - Local sign-up opens (P16);
   - replace the `mailchimp-form` block with the list sign-up from PR #3096, tenant by tenant. Until then, sign-ups land in Mailchimp and arrive with each import;
   - switch off the Mailchimp sync for that medium.

   The Mailchimp channel itself stays in the code until the last medium has moved.

## 7. Configuration

New env vars, each with a row in the env table of `.ai/development.md` and set per medium in `application-configuration`:

- `NEWSLETTER_QUEUE_REDIS_URL`: the queue Redis, with the medium's user and password (D12). Unset means the SMTP channel is unavailable, as on review environments (D11).
- `NEWSLETTER_QUEUE_PREFIX`: the medium's key prefix (D12). Required with the URL; without it the API refuses to boot.
- `NEWSLETTER_SEND_RATE_PER_HOUR`: mails per hour, for the limiter (§6.3). The default when unset is 100, a new Brevo account's limit. Set it to 1000 once Brevo has raised the medium's account (O8). With the URL set, a value that is not a positive integer stops the API from booting. The limiter works per prefix, so per medium, like the Brevo account (P10).
- `NEWSLETTER_TRACKING_SECRET`: the token key `v=1`, at least 32 bytes. Required with the URL; without it the API refuses to boot. Later keys are added as `NEWSLETTER_TRACKING_SECRET_V2` and so on.

Per-medium settings (`Setting` rows, seeded like `NEWSLETTER_DOUBLE_OPT_IN`): `newsletterTrackOpens` and `newsletterTrackClicks`, both on by default (D10). Editors change them on the settings page (§6.10).

## 8. Infrastructure: the queue Redis

For whoever provisions it. There is one instance for all media (D12). It must exist in the cluster from M3 on (§9), and is never set up on review environments (D11).

- **Version:** Redis ≥ 6.2, or Valkey. BullMQ 6.7 requires 5.0 and recommends 6.2.
- **`maxmemory-policy noeviction`:** BullMQ warns on anything else, and an evicted key means a lost or broken job.
- **Persistence:** AOF `everysec`. If data is lost anyway, the affected campaigns read as `stalled` or `overdue` and are resumed by hand (§6.4).
- **One user per medium** (D12), with the keys `~<prefix>:*` only.
  - Allowed: `EVAL` and `EVALSHA` (BullMQ's scripts); the read, write, blocking and stream commands its scripts and workers send; `INFO`, for BullMQ's version and eviction check; and `CLIENT SETNAME`, because BullMQ rethrows a refusal there.
  - Denied, because each reaches other media:
    - `CLIENT LIST` and `CLIENT KILL`;
    - `SCRIPT FLUSH` and `FUNCTION`;
    - `FLUSHALL` and `FLUSHDB`;
    - `KEYS` and `SCAN`;
    - pub/sub and the admin commands.

    So our code never calls `Queue.getWorkers()`, which runs `CLIENT LIST`. `Queue.getJob`, which recovery and `sendAlert` use (§6.4), only reads the job's keys under the prefix.
  - Pin the final list against a real Redis in M2, and record it in gotchas-api next to the Dragonfly entry.
- **Topology:** standalone. Redis Cluster would need a hash-tagged prefix.
- **TLS** with the internal CA, which the API pods already trust through `NODE_EXTRA_CA_CERTS`.
- **Size:** about 1 KB per queued mail. The peak is the sum of the largest lists of the media that may send at the same time. It is close to zero between sends.
- **Local:** a `redis:7-alpine` service in `docker-compose.yml` with `--maxmemory-policy noeviction`, and the URL with the prefix `local` in `.env`. The E2E stack uses the prefix `e2e` (§10). Do not use the local Dragonfly: it runs with `--cache_mode=true` and evicts.

### Per-medium onboarding

Each medium that switches needs these steps, each with a named owner (ops or the medium's contact). For the first medium, steps 1–6 come before M3 (§9) and the rest belong to M5.

1. **Queue Redis:** the medium's user (D12), and the env vars from §7 set in `application-configuration`.
2. **A Brevo account for newsletters only** (P10), on a plan that allows newsletters over the relay (D7):
   - the sending subdomain authenticated in Brevo (its DKIM and verification records, and SPF as Brevo asks);
   - a DMARC record (at least `p=none`, with reports);
   - Brevo's open and click tracking switched off the way Brevo confirmed, and any unsubscribe footer (O8). Write the exact steps down here for the first medium;
   - an SMTP key for the sender settings;
   - Brevo asked to raise the account's relay limit from 100 to 1000 mails an hour (O8), and `NEWSLETTER_SEND_RATE_PER_HOUR` set to what Brevo granted;
   - the sending domain in Google Postmaster Tools, which the ramp reads (§6.11).
3. **Webhook:** a transactional webhook in that account for `delivered`, `soft_bounce`, `hard_bounce`, `invalid_email`, `blocked`, `spam` and `unsubscribed`, pointed at `/newsletter-webhooks/<senderId>?key=…`.
4. **Tracking base URL** (optional, §6.6): a subdomain of the medium's domain, its DNS entry, a TLS certificate and a route to the API, entered as `https://<subdomain>` in the sender settings.
5. **The medium's website** deployed with both newsletter routes (P5, §6.5). Open `/newsletter/unsubscribe/test` there to check.
6. **Sender settings** in the editor: Brevo's SMTP login and key, TLS mode `starttls` on port 587, From, Reply-To, organisation name, postal address, and the phone number if the issues use `LIST:PHONE`.
7. **Lists** created and imported from Mailchimp, and the merge-field definitions checked (§6.11). The medium confirms that its websites sign readers up for these lists through the `mailchimp-form` block only, and that nobody expects auto-subscribe or the profile page to add readers before the list is SMTP-only (P16).
8. **The Mailchimp audience webhook,** before the first ramp step, which refuses without it (§6.11):
   - registered with the button in the sync integration (`registerMailchimpAudienceWebhook`);
   - checked by unsubscribing an internal test contact in Mailchimp. Within a minute, its local subscriber rows must show `unsubscribedAt`, on the audience's list and on its interest lists, and the integration's last webhook time (`lastWebhookAt`) must have moved.
9. **A tracked campaign to an internal list,** not a test send (P4), on the medium's production, since no review environment has the queue (D11):
   - read in Gmail, Outlook and Apple Mail;
   - SPF, DKIM and DMARC shown as passing in the received headers;
   - no link wrapped by Brevo and no Brevo pixel in the source.

## 9. Milestones

Each milestone ships behind the features named and leaves master releasable.

### M0: prerequisites
- ~~Ask Brevo for the relay's rate limit~~: 100 an hour, raised to 1000 (O8), 2026-12-14.
- ~~Agree the Redis ACL scheme~~: one shared instance, with a prefix, an ACL user and so its own queues for each medium, as D12 says (2026-12-14). Still to do: provision it before M3. Until then everything runs on the local stack (D11).
- ~~Count the `settings.syncprovider` rows~~: every medium has exactly one (2026-12-14). The D8 migration keeps its refusal as a guard (P12).
- Land PR #3096 as described in §6.1. Agree who rebases it, together with its author.
- Name an owner and an estimate for each milestone. Pick the first medium: it hosts the M3 calibration.
- Wireframes for the send dialog, the send progress, the report and the ramp view (§6.10): drafted on 2026-12-14 ([canvas](https://claude.ai/artifact/AtTX8HDG9cUtDSgQSU3VST)). Still to do: the team agrees them before M2 and M4 start.
- ~~Agree the proposals P1–P16~~: agreed on 2026-12-14, P5 changed to the tenant websites (§2).

Done when lists and subscribers are on master behind their feature, and each milestone has an owner and an estimate. The ACL scheme, the sync configurations, Brevo's rate and P1–P16 were settled on 2026-12-14.

### M1: merge engine
- The shared evaluator, with the sync specs unchanged and green.
- The `newsletter_merge_fields` table (D8), filled from the sync row by its migration, which refuses more than one row (P12); the sync reading it; the definitions page.
- The interpreter, compiler and validator in `libs/newsletter/email`, with the four rendering contexts, the web scope and the system-tag table (§6.2).
- `previewNewsletterCampaign(id, userId)` and «Vorschau als …».
- The `list` condition kind, refused by the Mailchimp `publish` (P15).

Done when the editor previews an issue as a real user with resolved values, and the publish report lists unknown and SMTP-incompatible tags. This is useful for Mailchimp campaigns as well.

### M2: sending (feature `newsletter-smtp`)
- The data model migration and the sender integration (API and editor form).
- The queue module, the docker-compose Redis, the health indicator, and the ACL list pinned (§8).
- The compiler without tracking: links validated and stored but left unchanged, no pixel.
- Scheduling through delayed jobs, the state table and concurrency rule of §6.4, the prepare and mail processors, the completion check, recovery, `sendAlert`, pause, resume and cancel.
- The headers, the `/nl/u` and `/nl/test-unsubscribe` endpoints, the `unsubscribeNewsletter` mutation and the `newsletterUnsubscribeInfo` and `newsletterWebVersion` queries.
- The two website pages (P5): the factories for both stacks and the route files in every tenant app.
- Synchronous refusals and the Brevo webhook (§6.8).
- Editor: the channel switch with the list, the send dialog, test sends and send progress.

Done when, on the local stack (D11):
- a send to an internal list of about 100 addresses arrives in Mailpit, personalised, with `List-Unsubscribe` and `List-Unsubscribe-Post`;
- one-click unsubscribe removes the subscriber;
- killing one of two local API processes in the middle of a send neither loses nor duplicates mails. Only `unknown` rows may appear, and a resume afterwards leaves no row `sending`;
- an SMTP server that answers 421 pauses the queue instead of failing rows;
- an SMTP server that drops the connection after the end of `DATA` leaves the row `unknown` and receives the mail once;
- an SMTP server that refuses `AUTH` pauses the campaign with `sendError` and fails no row;
- a campaign to a list whose readers are all skipped ends `sent`;
- a load test with 50k recipients against Mailpit (never a real relay) runs at the configured rate, with Redis memory and database load within limits.
  - On the local stack it measures our side, not the cluster's.
  - Model it on the existing `@load` scenario `e2e/features/website/renewal-load.feature`, and gate it the same way (`isLoadTestAllowed`).

### M3: tracking
- Link rewriting, UTM parameters, the pixel, the honeypot, the `/nl/o` and `/nl/c` endpoints.
- The per-medium switches and the campaign override (D10).
- The classifier, events, recomputed delivery counters, reclassification, and the delayed `clicked` evidence.
- The first medium's onboarding steps 1–6 (§8).
  - Calibration needs real inboxes whose proxies and scanners reach a public API that has the queue. Only a medium's production has both (D11), unless a staging environment gets the queue.
  - The feature stays off for every other medium.
- A calibration week of tracked campaigns to an internal list there (not test sends, P4), then the thresholds pinned in specs. The first real Brevo mails and webhooks settle O8's points 1 and 3.
- A draft paragraph for the media's privacy policies, in German and French. It says:
  - what is recorded per reader, and why;
  - for how long, as P14 sets it: shortened IP and user agent for 30 days after each hit; raw events until 90 days after the send; open and click data per reader, including the address evidence a click leaves, for 12 months; after that only the date of the latest click, as proof that the address works, without the issue; the delivery record (address, send time, bounce, block, complaint, unsubscribe) as long as the issue is kept, deleted with the account;
  - nothing about click evidence from Mailchimp campaigns or transactional mail, which is kept until the account is deleted (§6.9). Check that each medium's policy covers that already;
  - that Brevo is a processor, and how to object.

Done when, in a tracked campaign to an internal list:
- an open in Gmail on the web counts as one human open;
- in an Outlook account behind Defender, the scanner's fetches and link checks are `scanner` and leave no `clicked` evidence. An open by the reader counts as one human open;
- in Apple Mail with Mail Privacy Protection on, the pixel fetch is `appleMpp` and counts as a machine open, not a human one. A click there counts as a human click and an implied human open.

### M4: analytics
- The metrics and breakdowns from §6.9, the report tab and the list columns.
- The retention and roll-up job (§6.9, P14).

Done when:
- the report of an M2/M3 campaign shows every metric;
- a campaign whose send started more than 90 days ago reads the same engagement figures from `NewsletterCampaignStats`;
- an open after the roll-up changes nothing, and an unsubscribe after it still moves the unsubscribe rate;
- a campaign left paused is rolled up and cleared on the same clock.

### M5: first medium off Mailchimp
- First, on a test audience: replicate a marked draft in Mailchimp and read the copy's title. The answer decides the marker rules (§6.11, the counterpart's identity).
- The import with dry run, including contacts without a user (D9), the conflict rules, the interest-group rules and the import runs on their own queue (§6.11).
- The ramp (D13): `rampState` and its checks in the schedule, the prepare job, `duplicateForRamp` and the counterpart's publish; the sign-up block of P16; the ramp step with its stored tag; `rollBackNewsletterListRamp`; `duplicateForRamp` with the locks on both campaigns; `discardRampCounterpart`; the counterpart's publish (its list lock, its check of the source, its subject and its recipients); the nightly import; the local unsubscribe from the audience webhook under the import's rules; and the ramp view.
- The rest of the first medium's onboarding (§8), then its ramp over 2–4 weeks while the other media stay on Mailchimp.
- After the ramp, the website sign-up block, tenant by tenant.

Done when:
- the first medium's list goes out over SMTP only, with `rampState` `smtp`;
- at every ramp step, Mailchimp's recipients and the ramped readers added up to the list, and no address got both mails. Check this by comparing the SMTP delivery rows with the Mailchimp campaign's sent-to report;
- every step stayed below the thresholds of §6.11 before the next one began;
- going back to Mailchimp was rehearsed on a test audience: local unsubscribes reached Mailchimp before the tag was removed, and none of those readers got the next Mailchimp issue. A ramp step after it, followed by a ramp issue, gave nobody both mails.

## 10. Testing and verification

Test-first, per `.claude/docs/testing.md`: write a failing spec, watch it fail for the right reason, then implement.

- **Pure functions** (the evaluator, interpreter, compiler, validator, token codec and `classifyHit`) get exhaustive table specs. The interpreter specs include:
  - the footer's `IFNOT:ARCHIVE_PAGE` sequence, and the empty-branch forms of `INTERESTED` and `INLIST`;
  - each rendering context: a value with `&`, `<` and a quote in HTML text, in an attribute, in the text part (no entities) and in the subject (no header injection);
  - `HTML:LIST_ADDRESS_HTML` in the HTML and the text part;
  - the web scope: fallbacks, conditions as "not a member", untracked links, `UNSUB` without `href`;
  - every entry of `SYSTEM_MERGE_TAGS` named in the §6.2 table;
  - link classification: relative, fragment, protocol-relative and `javascript:` hrefs, and UTM appended to the website's links only;
  - the size count: every `WEP:` tag counted as a URL of its real length, with `trackingBaseUrl` both local and a long subdomain.
- **`classifyHit`** also covers an Apple MPP fetch within 60 seconds of the send, which must be `appleMpp`, not `scanner`, and three links within 5 seconds, which leave all three clicks `scanner` and no `clicked` evidence.
- **The sync extraction** is pinned by `mailchimp-sync.service.spec.ts`. Before the move it gains specs for an empty first name, an empty name and `user.firstName|user.name` (they pass on today's code); from then on it is left untouched. The newsletter mode gets the same three cases: the fallback, and the pipe falling through to `user.name`.
- **The snapshot:** a fallback, the postal address and the list name edited after the compile change neither the remaining mails nor the web version; neither does a deleted definition. Before the compile, `newsletterWebVersion` returns the current document.
- **The D8 migration, against a real database:** one sync row yields its mappings as definitions, in order, each with its tag as label, no description and the fallback `''`; two rows, or two mappings with one tag, make the migration fail and name them (P12).
- **Processors** run against a fake transport. Cover:
  - throttling (rate limit, row back to `pending`);
  - temporary errors before the handover (retry, then `failed` on the last attempt);
  - permanent recipient errors (`UnrecoverableError`). With 5.1.1: `bouncedAt`, `bounceDetail` and `hardBounce` evidence under the webhook's key, so a later `hard_bounce` webhook adds nothing. With 5.7.1, or a 550 without an enhanced code: `failed` and nothing else;
  - an `unknown` outcome sets `sentAt`, as success does;
  - a sender refusal (campaign `paused`, row `pending`, no row `failed`);
  - a stalled rerun (`unknown`, no send), also on a paused or cancelled campaign;
  - a rerun that finds its row final already: it runs the completion check. If the row was the last, the campaign completes, as `sent`, and as a started `canceled` that gets its `finishedAt`;
  - pause or cancel (no-op);
  - completion: the last job sets `sent`;
  - an address change between prepare and send;
  - each second check at send time: unsubscribed, unconfirmed, inactive user, no longer eligible;
  - a final cancel: the remaining rows become `skipped`/`canceled`.
- **The SMTP failure classes against a fake server** (`smtp-server`): it refuses or drops the connection at connect, `EHLO`, `STARTTLS`, `AUTH`, `MAIL FROM`, `RCPT TO`, during `DATA` and after its end. Each case must land in its class (§6.4), and no case may deliver a mail twice.
  - The same server without STARTTLS must make `starttls` mode fail rather than send in clear.
- **The state machine against a real database,** because the locks and the partial unique index exist only there:
  - two users with one address yield one mail and one `duplicateAddress` row, also when the prepare job is retried halfway;
  - the prepare job's terminal failure, on an `UnrecoverableError` and on the last attempt, moves the campaign to `failed` with `sendError`; so does the worker's `failed` event;
  - an empty list, and a list whose readers are all skipped, end `sent`;
  - a pause or cancel committed while the prepare job is between pages: the prepare job writes no further row and never sets `sending`;
  - a claim racing a pause: either the claim commits first and its mail goes out, or it finds the campaign paused; never both;
  - a cancel while a mail is in flight, which is then throttled, refused by the sender or fails temporarily: in each case the row ends `skipped`/`canceled`, and the campaign gets `finishedAt`. The same three with a pause instead: the row stays `pending`, and the resume sends it;
  - an edit racing the prepare job either is compiled or is refused; an archive racing a schedule leaves either an archived campaign or a scheduled one, never a scheduled one in the archive;
  - a channel change is refused once the campaign is scheduled or published to Mailchimp, and the prepare job refuses a campaign whose channel is not `smtp`;
  - an event racing the roll-up is either rolled up or records nothing, and never lands after it;
  - concurrent hits on one delivery: three clicks in parallel end as three `scanner` events; a honeypot hit in parallel with a click reclassifies the click; parallel opens leave counters equal to a recount from the events;
  - a prepare job that dies while it stores the snapshot, then retried: one set of links, and a snapshot that is whole or absent, never in part;
  - lost Redis with rows in `sending`: resume turns them `unknown`, re-adds the `pending` ones, and the campaign completes;
  - resume of a paused campaign whose last mail finished while it was paused: `sent` at once;
  - `sendAlert`: `stalled` only when the queue holds no job; a long queue behind another campaign is not `stalled`.
- **Service specs for D6:** scheduling is refused once `startedAt` is set, including when the only non-final rows are `unknown` or `sending`; rescheduling after an early cancel rebuilds rows and snapshot under a new generation; edits are refused while the campaign is locked; `archive` refuses a scheduled campaign.
- **Classifier and counters:** after a honeypot hit, a delivery's counters read as if the scanner hits never happened, and no `clicked` evidence is recorded for them.
- **Metrics:** an open, a click, an unsubscribe and a complaint on an `unknown` row each move it to `sent`, and it counts once, in numerator and denominator alike. No rate passes 100 % on a campaign with `unknown` rows. The hard-bounce rate counts refusals at send time, over recipients. After the roll-up, a late hard bounce or block moves the outcome counts and leaves the open, click-through and click-to-open rates as they were.
- **Evidence:** newsletter evidence reaches the delivery's user only, for the delivery's address. A bounce that arrives after the reader changed address leaves the new address alone, and another user with the same address gets nothing.
- **Roll-up:** after it, an open or click records nothing and leaves the counters as they were; an unsubscribe, bounce or complaint still sets its delivery field and evidence; the report reads the same engagement figures as before it. A campaign left paused is rolled up 90 days after `startedAt`.
- **Retention:** 12 months after the send, the newsletter `clicked` evidence of its deliveries is gone except each address's newest, whose `providerEventId` is cleared; no user's email-quality level changes. `ipPrefix` and `userAgent` go 30 days after each hit, also for a hit long after the send.
- **Controllers** get HTTP-level specs on a real `NodeAdapter` app, like `libs/api-token/api/src/lib/response-back-reference.spec.ts`. Unit specs cannot catch the raw-response pitfalls. `POST /nl/test-unsubscribe` changes nothing; `GET /nl/u/:token` answers 303 to the website's page and unsubscribes nobody.
  - The honeypot token gives a `scanner` event and a 302 to the website.
  - `newsletterWebVersion` before and after the compile, and never from the anonymous cache.
  - Every tracking URL is built from `trackingBaseUrl`, also from the local default `http://localhost:4000`.
- **Test sends:** no rows are written, links are the original URLs, `ARCHIVE` is the campaign's web version, `UNSUB` points to the website's test page and `List-Unsubscribe` to the test endpoint. The list tags carry the campaign's list. A campaign without a list, and a Mailchimp campaign, are refused.
- **Unsubscribe:** a second POST writes no second event; an unsubscribe on an `unknown` row moves it to `sent`, also after the roll-up.
- **Switches:** with clicks off, the mail carries no honeypot and no tracked link.
- **Boot and scope:** `app.module.boot.spec.ts` covers the processors (§6.3). It boots without `NEWSLETTER_QUEUE_REDIS_URL`, and with it. With the URL it refuses to boot without a prefix, without a tracking secret, or with a send rate of 0.
- **The Brevo webhook:**
  - fixtures for each row of the table in §6.8 (the transactional provider's specs have Brevo payloads to start from);
  - a wrong key (401), an unparsable payload and an unknown delivery (200, nothing written);
  - a database failure: 429, and the same payload retried afterwards is applied once;
  - a soft bounce, then a hard bounce: each keeps its own reason;
  - the same payload twice: one event row, one piece of evidence, the same delivery fields;
  - out of order: `delivered` after `hard_bounce` leaves the delivery bounced and out of delivered;
  - `blocked` after the row was `sent`: the state stays `sent`, the row leaves delivered, and no evidence is recorded;
  - three soft-bounced mails to the current address skip it in the next prepare and the one after; a `delivered` in between does not; three on an old address do not skip a new one; 30 days after the latest, the address gets one mail again;
  - an event for an `unknown` row moves it to `sent`.
- **Import and ramp:**
  - only `subscribed` contacts become users, and none of them gets a mail;
  - a name longer than 50 characters is cut, and the contact is imported;
  - each conflict rule of §6.11, including a local re-subscription later than Mailchimp's unsubscribe;
  - a second run changes nothing, and nobody unsubscribed locally is resubscribed;
  - interest groups: a group left in Mailchimp deletes the row, and joining it again there subscribes again; a reader's own unsubscribe survives both; a list joined on the website survives an import where Mailchimp still says no;
  - import runs: a dry run's counts are readable after its job is gone; a second run while one is open is refused; a failed run does not block the next; a run whose job was lost is marked `failed`; a ramp run imports before it ramps;
  - a dry run changes nothing, `lastImportAt` included; a real run that fails leaves `lastImportAt` as it was;
  - the prepare job of a ramping list takes ramped subscribers only, and fails with `sendError` when the list's import is more than 24 hours old;
  - case-variant addresses: users `Jane@x.ch` and `jane@x.ch`, both subscribed to an audience's list and one of its interest lists, and to a list of another audience. A webhook `unsubscribe` for `jane@x.ch` unsubscribes both users from the audience's two lists and leaves the other audience's list alone; the import does the same. A subscribed contact `JANE@x.ch` creates no third user;
  - the audience webhook: an `unsubscribe` or `cleaned` unsubscribes the reader from the audience's list and every interest list with that `mailchimpListId`, and from no list of another audience, with `fired_at` as `unsubscribedAt`. A row already unsubscribed keeps its time. A webhook that arrives after a newer double opt-in here (`confirmedAt` later than `fired_at`) leaves the row subscribed. A payload without `fired_at` uses the time of receipt. The import and the webhook give the same result for the same case;
  - the ramp step stores `mailchimpRampTag` once, and before any tag call: a first step that fails after the store, retried after a slug change, still tags with the stored name. A later step after a slug change still tags with the stored tag, and so do the counterpart's exclusion and going back. The step refuses while no audience webhook is registered;
  - `rampState`: an SMTP campaign of a list that is `mailchimp` or `rollingBack` cannot be scheduled, and the prepare job fails it with `sendError` when the list became so after the schedule. The first step moves `mailchimp` to `ramping`, and a step is refused on a list that is `rollingBack` or `smtp`;
  - a schedule racing the start of a rollback: either the schedule commits first and the rollback refuses, or the rollback commits first and the schedule refuses;
  - a rollback that fails after deleting the tag leaves the list `rollingBack`. Scheduling, the prepare job, `duplicateForRamp` and a counterpart's publish are refused until a retry finishes; the retry ends `mailchimp`;
  - an old source: an SMTP campaign sent before a rollback, with an unsent counterpart. The rollback deletes the draft and its row. After a new ramp step, `duplicateForRamp` and the publish refuse that source, and nobody who got it over SMTP gets it from Mailchimp. A counterpart Mailchimp sent before the rollback stays;
  - a counterpart scheduled in Mailchimp fails the rollback before any unsubscribe or tag call, and the list stays blocked. So does a scheduled campaign without a marker whose recipients exclude the tag;
  - publish against rollback: a counterpart's publish paused between its Mailchimp write and its database update while a rollback starts. The rollback waits, or refuses after `lock_timeout`; once the publish commits, the rollback discards its draft, and no draft survives. A publish that starts after the rollback refuses without any Mailchimp call. The same for `duplicateForRamp`;
  - two publishes of one counterpart at once, and a publish racing its discard, leave one draft or none, and never one that no row tracks;
  - the marker. A publish's process dies right after the draft is created, before the recipients are set and before the database write; the next publish adopts that draft, sets its recipients and stores its id, and Mailchimp has one draft. The same with a death after the recipients are set. With two drafts carrying the marker, the publish adopts one and deletes the other. The subject line never contains the marker;
  - a discard of a counterpart whose id was never stored deletes its marked draft;
  - the marker lookup pages: an orphan on the second page of 1000 is found. An orphan whose Mailchimp `create_time` is a minute earlier than the counterpart's local `createdAt` is found too;
  - a Mailchimp replica of a marked draft, in the fake, gets the behaviour the live check found. With its own title, it is never adopted or deleted. With the same title, the publish refuses with both named, and the discard and the rollback leave a replica that is a draft alone and name it; a replica that is scheduled fails the rollback before the tag is touched;
  - the rollback deletes the list's marked drafts, also those whose id was never stored, and fails on a marked one that is scheduled. An unrelated campaign with the same tag exclusion but no marker survives and is named in the run's result;
  - the deadline: Mailchimp (faked) hangs during a publish. The request is aborted at 60 s, the publish throws and the transaction rolls back, and only then is the list row free. Prisma's timeout never fires first. A rollback started meanwhile waits for the row, or refuses after `lock_timeout`;
  - a late write: the fake finishes a create after the client aborted it. The rollback's job, starting after its wait, finds the marked draft and deletes it. A tag addition that lands after the rollback is removed by the next ramp's first step before it tags anyone;
  - the switch to `smtp`: a confirmed, eligible reader who is not ramped blocks it. An unsubscribed, pending, inactive or ineligible row does not. Once every reader of the audience is ramped, the switch succeeds. The ramp step picks from that same audience;
  - P16: while a list is not `smtp`, auto-subscribe skips it and the website's subscribe refuses it; unsubscribing works in every state;
  - rollback, then a new ramp, then a ramp issue. Set up readers ramped before the rollback and ramped again, readers ramped before and not again, and readers new to the ramp. The counterpart's publish tags the first and the third group again; every reader gets exactly one mail, over SMTP or from Mailchimp;
  - rollback: refused while a campaign of the list is scheduled or sending; it pushes local unsubscribes before it deletes the tag; a run that fails after deleting the tag repeats cleanly and ends with no `rampTaggedAt` and no `rampedAt`;
  - `duplicateForRamp`: a second call returns the first counterpart, and two calls at once make one. It refuses a source that is not scheduled, or is cancelled, failed, archived, not on the SMTP channel, or of a list that does not ramp;
  - while a counterpart exists, edits of the source's title, document, list or channel are refused, and so is a reschedule with another subject or preheader; the same subject and preheader are accepted. Edits of the counterpart's title, document, list or channel are always refused. `duplicate` of a counterpart has no `rampSourceId`. Archiving and unarchiving a counterpart keep the source locked;
  - `discardRampCounterpart`: a Mailchimp draft is deleted, then the row, and the source can be edited and get a new counterpart. A 404 from Mailchimp counts as deleted. A Mailchimp campaign that is scheduled, sending or sent is refused, and the source stays locked;
  - the counterpart's publish refuses when its source was cancelled or failed, or started before the list's last rollback, or when the list is not `ramping`. It uses the source's subject (the title when empty) and the preheader;
  - the publish of a ramp counterpart tags the stragglers first, then sends to the list's readers without its tag: the whole audience for the audience list, the group for an interest list. It refuses a document with a `list` condition, and refuses when Mailchimp has no tag of the stored name while the list has ramped readers. Two lists ramping at once each exclude only their own tag;
  - a Mailchimp campaign without `rampSourceId` still goes to the whole audience.
- **Website pages** (P5), in `libs/membership/website` and `libs/utils/website` (Vitest):
  - the unsubscribe page calls no mutation when it renders, only when its button is pressed, and then confirms; the test page's button changes nothing; a broken token shows the explanation;
  - the issue page renders `webHtml` in a sandboxed `iframe` with `srcdoc`, and its links open outside the frame;
  - every tenant app has both routes: a spec that walks the tenant apps (Pages Router `pages/`, TanStack `src/routes/`) and names any that lacks one. A missing route breaks the unsubscribe link in that medium's issues, so it must not depend on someone remembering;
  - `pnpm tsc -p ./apps/<app> --noEmit` for the tenants whose route files change, as CLAUDE.md asks for `apps/`.
- **E2E, on the local stack only** (D11): one Gherkin journey. Schedule a campaign to a small list, read the mail in Mailpit (`@mail`, `MAILPIT_URL`), open the unsubscribe link on the website, press the button, and check the subscriber. Then open the web version link and see the issue in the website's layout.
  - `run.ts` has to start the docker-compose Redis next to Mailpit, and give the local API `NEWSLETTER_QUEUE_REDIS_URL` with the prefix `e2e` (`localStack` in `e2e/support/targets.ts`).
  - Tag the journey so that review, staging and production runs skip it.
  - Derive it with the `gherkin-from-changes` skill.
- **Commands:**
  - `pnpm nx test newsletter-email`, `newsletter-api`, `newsletter-editor`, `membership-api`, `membership-editor`, `mail-api`, `health-api`;
  - before calling anything done: `pnpm nx affected -t lint test --uncommitted`;
  - plus `pnpm nx run editor:typecheck` for editor changes and `pnpm tsc -p ./apps/api-example --noEmit` when `apps/api-example` changes;
  - for new runtime packages: `node docker/check-runtime-deps.js dist/apps/api-example apps/api-example/package.json` after a build.

## 11. Docs to update as the work lands

- `.claude/rules/external-mail.md`: the newsletter sender and its own Brevo account per medium (P10), the SMTP channel, newsletter evidence sources (`newsletter:` event ids, through `recordUserSignals`), the tracking endpoints.
- `.claude/rules/infrastructure.md`: the queue Redis and its users per medium, where workers run, the env vars.
- `.ai/development.md`: the env table and the local Redis.
- `.claude/rules/gotchas-api.md`: the queue Redis command list (§8), and anything else that costs real time, for example BullMQ details found on the way. Three load-bearing rules from §6.4 belong there too: a mail job retries only failures that prove the relay did not take the message (P11); every status-dependent write locks the campaign row first; and a mail job gives its row back under that lock, acting on the status it reads, or a cancelled campaign never finishes. Two more belong there as well: the newsletter webhook answers 429 to a failed write, where the mail webhook answers 200 (§6.8); and every hit locks its delivery row before it classifies (§6.7). And one for whoever adds a way to send a list: it must check the list's `rampState` under the list lock, as the schedule and the prepare job do (§6.11). Also: a Prisma interactive transaction that spans remote calls needs one deadline for all of them, enforced with an `AbortSignal`, and a Prisma `timeout` longer than that deadline. Prisma's default of 5 s ends the transaction, and a Prisma timeout releases the locks without cancelling the request in flight (the counterpart's publish, §6.11).
- `.claude/docs/repo-map.md`: newsletter lists, if PR #3096's line does not land with it.
- The website rules file under `.claude/rules/`: every tenant app needs the two newsletter routes (P5), and a new tenant gets them with its other shared pages such as `confirm-email`. The route spec of §10 enforces it.
- `.claude/docs/tanstack-start-migration.md`: the two routes are among the shared pages a tenant migrating to TanStack must carry over.
- `e2e/README.md`: the Redis the local stack starts for the newsletter journey.
- Changelog entries (`pnpm run changelog:create`) for every editor-visible step.

## 12. Risks

- **Deliverability is the largest risk, not the code.** A new sending domain that sends tens of thousands of mails at once gets throttled or junked by Gmail and Bluewin.
  - The Brevo setup (P10) and the ramp (D13) matter more than any module above.
  - On shared IPs, other Brevo customers affect our reputation too. Brevo watches its pools; we cannot.
- **A large issue takes hours over SMTP.** At Brevo's 1000 mails an hour, 10,000 readers take 10 hours, where Mailchimp needs minutes. Two campaigns of one medium share that rate. During the ramp, SMTP readers get their copy later than Mailchimp's readers do.
  - The send dialog shows the expected end of the send (§6.10), so editors can start an issue early enough, the evening before for a morning issue.
  - The rate is an env var (P6). Ask Brevo for more once the domain has a history.
- **The queue first runs in a cluster on a medium's production** (D11, M3). Internal sends there are its first real test. Keep the feature off for every other medium until they pass.
- **During the ramp each issue goes out through two channels** for 2–4 weeks. A mistake in the tag exclusion means double mails, or none. The Mailchimp publish report shows both counts before each send (§6.11).
  - Mailchimp has no idempotency key, so a write it finishes after we aborted the request cannot be ruled out. The marker, the rollback's 5-minute wait and the tag cleanup on a new ramp cover the cases we know of (§6.11). What remains: a draft created later still, after the rollback looked. Nobody can send it without opening it in Mailchimp, and its title names it as a counterpart.
- **Open rates will look lower than Mailchimp's,** because Mailchimp counts Apple's automatic opens as opens. Readers who use Apple Mail with MPP count as human only when they click. Tell editors before the first report, or the new system looks worse than it is.
- **At most once means some readers miss an issue** (P11). A connection that drops after the handover leaves those rows `unknown`, and nobody resends them. The report counts them. If the share is ever noticeable, it points to a relay or network problem worth fixing, not a reason to retry.
- **Rebasing PR #3096 costs real work:** the editor views need a rewrite, and master has moved since September.
- **The classifier depends on IP ranges and user agents that change.** Keep the ranges file dated, and review it when the share of machine opens moves suddenly.
- **Large sends hold memory in the queue Redis** while they drain (§8). Size it for the largest lists that may send at once, not the average.

## 13. Not in scope (for now)

- Moving `/mailsend` or transactional mail onto the queue (D1).
- Our own mail server, and relays other than Brevo (D7).
- A dedicated IP (D13). Revisit it for a medium whose volume stays high and steady.
- A counts-only tracking mode (D10).
- Sending a campaign more than once, or later to people who subscribed after it went out (D6). A duplicate goes to the whole list again.
- Personal login links (`{{purl}}`) inside newsletters. Each one would mint a login code per recipient; this needs its own design.
- Limits per recipient domain (bluewin.ch, gmx.ch). BullMQ only offers them in its paid Pro edition; the global rate comes first.
- A/B tests of subjects, send-time optimisation, automations and drip campaigns.
- Resending `unknown` rows (P11), and a poll of Brevo's events for missed webhooks (§6.8).
- Recording opens and clicks after a campaign's roll-up (P13).
- Pushing local sign-ups into Mailchimp while a list moves (P16). A medium that cannot do without local sign-ups during its move needs this. It would push confirmed subscribers only, never pending or unsubscribed ones, with their interest groups, and tag them before any Mailchimp campaign can include them. It would also push those who joined during a ramp after going back.
