---
paths:
  - "libs/webhook/**"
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

| Env var | Default | Meaning |
| --- | --- | --- |
| `WEBHOOK_RETENTION_DAYS` | 30 | Finished deliveries (with attempts and messages) older than this are deleted nightly |
| `WEBHOOK_ALLOW_PRIVATE_TARGETS` | off | `true` lets http and private addresses through, for tests and e2e; only honoured where `APP_ENVIRONMENT` is `local`, `review` or `development` |
| `WEBHOOK_STORAGE` | Postgres | `memory` keeps everything in the process: for specs that boot the app without a database, never for a deployment |
| `APP_SECRET_KEY` | unset | Seals the signing secrets (shared with the integration credentials) |

Not built yet: the mail to the creator and admins (`WebhookNotifier` logs
for now), the subscription, invoice and gift-code events, the admin API
and editor, the subscribe API, the Zapier app. Not
used yet: the package's receiving side (`@VerifyWebhook`), which could make
incoming payment callbacks run exactly once.
