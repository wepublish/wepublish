---
paths:
  - "libs/webhook/**"
  - "libs/payment/api/src/lib/*webhook-events*"
  - "libs/gift-code/api/src/lib/*webhook-events*"
---

# Outgoing webhooks

`libs/webhook/api` (`@wepublish/webhook/api`) sends signed event notifications
in the [Standard Webhooks](https://www.standardwebhooks.com) format. **The
engine is the official `@nestjs/webhooks` on `@nestjs/outbox`**
([docs](https://docs.nestjs.com/http/webhooks)): it stores endpoints,
messages and deliveries in Postgres, signs, sends, guards against internal
addresses, rotates secrets and keeps the delivery log. Our lib adds what the
package does not have: the `@Webhook` decorator, the event catalogue, the
rule that an endpoint sends on behalf of its creator, personal data per
endpoint, and the feature switch. **Each message is sent once**
(`retry: false` in `webhook-config.ts`; retries are that one setting away),
nothing in a request waits for a receiver, and a message that is stored
survives a restart. Feature `webhooks` is the kill switch: off, nothing is
written and nothing is sent.

- **Business code uses `@Webhook`, never the sender.** Put it on the method
  that performs the action:
  `@Webhook('user.created', { after, before?, dedupeKey? })`
  (`webhook.decorator.ts`). `after(ctx)` returns the payload or `null` for no
  event; `before(ctx)` runs first and is awaited, for facts the method is
  about to change. `ctx` is `{ self, args, result, before, prisma }`.
  Annotate it as `WebhookContext<Args, Result, Before>`: the payload type
  follows from the event type, `args` and `result` are checked against the
  method (`tsc -p libs/webhook/api/tsconfig.spec.json` checks the
  `@ts-expect-error` cases in the decorator's spec; Vitest does not).
- **What the decorator guarantees:** the method does not wait for the
  webhook; neither a hook nor the sender can make it fail; a method that
  throws sends nothing (also when the row it wrote exists); it fires for
  calls a class makes to its own methods; it copies the metadata of
  decorators below it, so it can sit above `@PrimeDataLoader`.
- **The sender is injected by property, as `@PrimeDataLoader` does**, and the
  module is `@Global`, so a domain lib imports nothing but the decorator. The
  sender is a singleton: the decorator makes no class request-scoped. In an
  instance built with `new` (most unit specs) the decorator does nothing;
  `app.module.boot.spec.ts` proves the real app injects it.
- **A payload that several methods send is one composite decorator**
  (`applyDecorators`) in the lowest lib they share, not a copy per method.
- **A new event** is one entry in `event-catalogue.ts`: strict zod schema,
  example, and the permission an endpoint's creator needs to receive it.
  Payloads are thin: ids and facts, never name, email, address or payment
  details.
- **`WebhookSender.dispatch`** (what the decorator calls) writes nothing
  while no enabled endpoint subscribes (list cached 10 s). Otherwise it
  validates against the catalogue and writes the message to the package's
  outbox in a short transaction of its own
  (`prisma.$transaction(tx => webhooks.dispatch(tx, …))`), then
  `webhooks.notify()`: the worker delivers within milliseconds. It never
  throws.
- **`dedupeKey` names the fact** and becomes the message id (`msg_` +
  sha256, because the package refuses `.` and `:` in ids). A second report
  is refused by the outbox's unique id or, later, by the unique
  message/endpoint pair of the deliveries: sent once, for as long as the log
  keeps the message. Use it wherever a method can run twice for one fact.
- **Personal data uses the package's `tenant`.** We.Publish has no tenants
  inside an instance; an endpoint with `includePersonalData` is created with
  tenant `PERSONAL_DATA_TENANT` and gets a second message that carries the
  user's name and email, every other endpoint has no tenant and gets the
  thin one. **The message with name and email is stored** in
  `nest_webhooks.messages` until the retention deletes it (accepted by the
  product owner on 2026-12-10). Create endpoints with
  `tenant: tenantFor(includePersonalData)`; a tenant cannot be changed
  afterwards.
- **What the package does not store is in `WebhookEndpointSettings`**
  (Prisma, id = the package's `ep_…` id): creator, API key,
  `includePersonalData`, `pausedReason`. An endpoint without that row is
  refused and switched off.
- **Every request goes through `WebhookAccessTransport`**, which wraps the
  package's HTTP transport: it asks `WebhookEndpointAccess` whether the
  creator may still read the event, and otherwise pauses the endpoint
  (`endpoints.update(id, { enabled: false })`, `pausedReason`, notifier) and
  fails the delivery without sending. The package **switches off** an
  endpoint that answers `410` or has accepted nothing for five days
  (`WebhookNotifier` hears it through `WebhooksEvents`). A disabled endpoint
  gets nothing and nothing is kept for it.
- **A pause or switch-off is mailed** by `WebhookNotifier`: to the creator
  (for an endpoint an integration registered, the creator of the API key)
  and to the users in `WebhookEndpointSettings.notifyUserIds`, chosen in the
  editor from `webhookNotifiableUsers`. Chosen users count only while active
  and holding `CAN_GET_WEBHOOKS` (`activeUsersWhoMay`); with nobody left,
  everyone with `CAN_MANAGE_WEBHOOKS` gets it. The text is fixed and
  English, sent with `MailContext.sendComposedContent`, no template and no
  mail log entry. It never throws. The notifier reaches `WebhookEndpoints`
  through `ModuleRef`, because the package's module imports its module.
- **One timeout:** `WEBHOOK_TIMEOUT_MS` (15 s, `webhook-config.ts`), from
  resolving the name to the last byte read. The package accepts https to
  public addresses only, pins the checked address and follows no redirect.
  Do not add a second way to send.
- **Signing secrets are sealed** with a key derived from `APP_SECRET_KEY`;
  without that variable they are stored as they are.
- **The package's tables are in schemas `nest_webhooks` and `nest_outbox`,
  which Prisma does not model** and `prisma migrate` ignores. They are
  created by the Prisma migration `20261208120000_add_webhooks`, which holds
  the output of `PostgresOutboxStore.migrationSql()` and
  `PostgresWebhookStore.migrationSql()`; the stores run with
  `migrate: false`. **After upgrading either package, check
  `PostgresWebhookStore.schemaVersion` / `PostgresOutboxStore.schemaVersion`:
  if it rose, add a Prisma migration with `migrationSql({ from: <old> })`,
  or the API refuses to start.** Read the log through the package's services
  (`WebhookEndpoints`, `WebhookDeliveries`, both global), never with raw SQL.
- **The packages are ES modules with subpath exports.** `tsconfig.base.json`
  maps `@nestjs/webhooks/postgres` and `@nestjs/outbox/postgres` in `paths`,
  because the libs' `moduleResolution: node` cannot see subpath types.
- **Specs:** the unit specs mock the package's services;
  `webhook.module.spec.ts` runs the real package with its in-memory stores
  (`WEBHOOK_STORAGE=memory`) and a real HTTP receiver.
  `testing/fake-webhook-prisma.ts` holds only what We.Publish stores itself.
  A spec that boots `AppModule` without a database sets
  `WEBHOOK_STORAGE=memory` too.
- **The lib imports no domain lib** (domain libs import it).
- **`*.published` fires when something that was not public becomes public**,
  not on every publish: a new version of a public item is a later
  `*.updated`. A scheduled publication is announced **when it is scheduled**,
  with its future `publishedAt`; rescheduling announces it again, and
  withdrawing it before its time announces nothing (it was never public).
  `*.unpublished` needs the public state read in the `before` hook
  (`publicState`), because the URL and title are gone afterwards.
- **Hooks that need adapters read through a fact reader** the service
  holds (`ArticleWebhookEvents`, `PageWebhookEvents`: `publicState`,
  `snapshot`), reached as `self.webhooks`. The decorators for one domain are
  defined once next to the reader (`@ArticlePublishedWebhook()`,
  `@ArticleUnpublishedWebhook(reason)`) and put on each business method.
- **Subscription state is reported by decorators from `libs/payment/api`**
  (`subscription-webhook-events.ts`, the lowest lib all writers share):
  `@SubscriptionCancelledWebhook(subscriptionIdOf, { reason? })`,
  `@SubscriptionReactivatedWebhook(subscriptionIdOf, reason)` and
  `@SubscriptionCreatedWebhook(pick)`. The first two read the
  `SubscriptionDeactivation` record before and after the method and report
  the difference: a new record or a changed reason is a cancellation, a
  record that is gone is a reactivation, and a method that changes nothing
  reports nothing. **A new method that writes or deletes a
  `SubscriptionDeactivation` gets the decorator**; there are seven today
  (`MemberContext.deactivateSubscription`, upgrade and its revert, the
  nightly unpaid and expired steps, staff/reader reactivation, and
  `PaymentsService.applyIntentState`). The key is the record's id (plus the
  reason for a cancellation), so two processes report one fact once.
- **`subscription.cancelled` means "a cancellation was recorded"**, with
  `effectiveDate` often in the future; nothing fires when that day comes. The
  nightly expiry is stored as `userSelfDeactivated` and reported as `expired`;
  it deactivates one subscription per call
  (`PeriodicJobService.deactivateExpiredSubscription`), not all in one
  transaction. `replacedBySubscriptionId` is read from
  `Subscription.replacesSubscriptionID` of the newer subscription.
- **`MemberContext.createSubscription` takes `origin`** and reports
  `subscription.created` once the first invoice exists. Pass `null` only when
  the caller may still discard the subscription and reports it itself (gift
  redemption: `redeem` carries the decorator and fires after the code has
  paid). `importSubscription` never reports.
- **Paid invoices are reported by `@InvoicePaidWebhooks(invoiceIdOf)`**
  (`invoice-webhook-events.ts`): `invoice.paid`, plus `subscription.activated`
  for the first period of a subscription that was not imported, else
  `subscription.renewed`. It sits on `InvoicePaidNotifier.notify` and on the
  methods that mark an invoice as paid **without** `notify` (to keep the
  renewal mail from going out): `InvoiceService.markInvoiceAsPaid`, the
  nightly `SubscriptionService.markInvoiceAsPaid`, and staff create on a
  provider that never charges. `notify` also runs for unpaid invoices and
  after chargebacks, so the hook reads the invoice itself; the keys keep
  overlapping reports silent.
- **Payment providers are built outside dependency injection and know
  nothing of webhooks.** Hand an intent state to a provider through
  `PaymentsService.applyIntentState(provider, { intentState })`, never by
  calling `provider.updatePaymentWithIntentState` directly: the wrapper
  carries the decorators for a late payment (reactivation) and a chargeback
  (cancellation). A mocked `PaymentsService` in a spec needs
  `applyIntentState` to hand the call on.
- **A spec that automocks `@wepublish/payment/api` breaks every class with
  these decorators** (`decorator is not a function`): mock it with
  `importOriginal` and replace only what the spec needs.
- **Testing a decorated method without Nest:** set the sender by hand,
  `Object.assign(service, { [WEBHOOK_SENDER_PROPERTY]: { dispatch, prisma } })`,
  and wait a tick (`setImmediate`) before asserting; `prisma` is what the
  hooks read through.
- **Gift codes** (`libs/gift-code/api`, `gift-code-webhook-events.ts`):
  `@GiftCodePurchasedWebhook()` on `GiftCodeService.issueForInvoiceItem`
  reports the code that call issued (codes staff create do not fire);
  `@GiftCodeRedeemedWebhook()` on `GiftCodeRedemptionService.redeem` reports
  after the settle, and finds the code by the invoice it paid. Both read the
  code after the method, and neither payload carries the code itself.

| Env var | Default | Meaning |
| --- | --- | --- |
| `WEBHOOK_RETENTION_DAYS` | 30 | Finished deliveries (with attempts and messages) older than this are deleted nightly |
- **Administration is `WebhookAdminService` + `webhook.resolver.ts`**
  (`CAN_GET_WEBHOOKS` to read, `CAN_MANAGE_WEBHOOKS` to change, feature
  `webhooks`), on the package's `WebhookEndpoints` and `WebhookDeliveries`.
  The GraphQL type has no secret field: the secret is returned once, by
  `createWebhookEndpoint` and `rotateWebhookEndpointSecret`. Every change to
  an endpoint ends in `changed()`, which resets the sender's list of
  endpoints and the access cache; a new write path must too, or events start
  (or stop) late.
- **An endpoint is two rows**: the package's (`ep_…`) and our
  `WebhookEndpointSettings` with the same id. `createEndpoint` deletes the
  package's again if ours cannot be written; without ours the transport
  pauses the endpoint at its first send.
- **Status is derived, not stored**: enabled is `active`; disabled by the
  package (`gone`, `failing`) is `disabled`; disabled otherwise is `paused`,
  with `pausedReason` when the access rule did it. Nothing is held while an
  endpoint is off: its pending deliveries fail (`endpoint-disabled`) and can
  be sent again.
- **Personal data is fixed at creation.** It is the endpoint's tenant, which
  the package cannot change; `updateWebhookEndpoint` has no such argument and
  the editor shows the switch only when creating.
- **An endpoint sends for its creator; editing does not change that.** The
  caller may only add event types they may read themself. With an API key the
  actor is the key's creator, limited to the key's scopes, and `apiTokenId`
  is stored.
- **`createdBy` on `WebhookEndpoint` is resolved in `libs/user/api`**
  (`WebhookEndpointCreatorResolver`): the user lib imports this one, so the
  `User` type cannot be named here.
- **A test event bypasses `Webhooks.dispatch`**, which would send to every
  listening endpoint: `sendTestEvent` writes one message (id `msg_test_…`)
  and one delivery into the package's store (`WebhooksStorage.deliveries`)
  in the shape the package's fan-out gives them. Check that shape when the
  package is upgraded; `webhook-admin.service.spec.ts` sends one through the
  real worker.
- **The delivery log cannot be counted or filtered by date** (the package
  offers neither): `webhookDeliveries` reads one more than a page to know
  whether there is a next one, and `totalCount` is only what is known so far.
  A redelivery (`WebhookDeliveries.retry`) keeps the message id and the
  attempt log, and is refused while the endpoint is off or deleted.
- **The subscribe API is REST** (`webhook-subscription.controller.ts`,
  `POST` / `DELETE /webhooks/subscriptions`, one event type per call): the
  one REST route that is not a provider callback. It authenticates with
  `AuthGuard('api-token')`, by name, because `libs/api-token/api` depends on
  this lib; `apps/api-example/src/nestapp/webhook-subscribe.boot.spec.ts`
  proves the name finds the real strategy. `@Permissions` and the audit
  interceptor only see GraphQL, so the controller checks
  `CAN_MANAGE_WEBHOOKS` and writes the audit entry itself. A key can delete
  only what it registered (`deleteEndpointOfKey`, 404 otherwise).
- **`webhookEventSamples` reads the delivery log**: only a message that was
  sent to some endpoint can be a sample, test events are left out, and one
  fact that went out with and without personal data is shown once. It needs
  the event's read permission (and `CAN_GET_USER` for personal data): the
  samples are real. Until something was sent it returns the catalogue's
  example (`msg_example`).
- `webhookConnection` is the integration's auth test; `instanceName` is the
  host of `WEBSITE_URL`.
- The editor area is `apps/editor/src/app/routes/webhooks/`; the receiver
  guide is [docs/webhooks/README.md](../../docs/webhooks/README.md).
| `WEBHOOK_MAX_ENDPOINTS` | 50 | Endpoints per instance; every Zap of the Zapier app is one |
| `WEBHOOK_ALLOW_PRIVATE_TARGETS` | off | `true` lets http and private addresses through, for tests and e2e; only honoured where `APP_ENVIRONMENT` is `local`, `review` or `development` |
| `WEBHOOK_STORAGE` | Postgres | `memory` keeps everything in the process: for specs that boot the app without a database, never for a deployment |
| `APP_SECRET_KEY` | unset | Seals the signing secrets (shared with the integration credentials) |

Not built yet: the Zapier app. Not used yet: the package's receiving side
(`@VerifyWebhook`), which could make incoming payment callbacks run exactly
once.

Known gap: reverting an unpaid upgrade deletes the replacement subscription
whose `subscription.created` (origin `upgrade`) already went out; the original
gets `subscription.reactivated` with reason `upgrade-reverted`, the
replacement gets nothing.
