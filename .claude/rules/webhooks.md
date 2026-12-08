---
paths:
  - "libs/webhook/**"
---

# Outgoing webhooks

`libs/webhook/api` (`@wepublish/webhook/api`) sends signed event notifications
in the [Standard Webhooks](https://www.standardwebhooks.com) format:
at-least-once, no ordering, `webhook-id` = `msg_<event id>` on every retry.
Feature `webhooks` is the kill switch: off, nothing is sent and events stay.

- **Emit at the business action**, after the write:
  `WebhookEmitter.emit(type, data, { dedupeKey, subject })`. It never throws
  outside a transaction and writes nothing while no endpoint subscribes. With
  `tx` the row joins the caller's transaction and a failed write fails it.
- **A new event** is one entry in `event-catalogue.ts`: strict zod schema,
  example, and the permission an endpoint's creator needs to receive it.
  Payloads are thin: ids and facts, never name, email, address or payment
  details. Name and email are added at send time for endpoints with
  `includePersonalData`, and are never stored in the outbox.
- **The lib imports no domain lib** (domain libs import it); it reads through
  `PrismaClient`. `WebhookDispatcher` has an `@Interval`, so nothing it injects
  may be request-scoped ([gotchas-api.md](gotchas-api.md), `@PrimeDataLoader`).
- **Claims are `updateMany` with the expected state in `where`**, not locks.
  The specs use `testing/fake-webhook-prisma.ts`, whose `updateMany` is atomic
  like the SQL statement, so "two replicas, one send" is really tested.
- **Every request goes through `outgoing-request-guard.ts`** (https, ports
  443/8443, public unicast addresses only, connect to the checked IP, no
  redirects). Do not add a second way to send.
- **Rate-limit counters carry the second in their name**:
  `DistributedCounters.increment` renews the expiry on each call, so one name
  per endpoint would never start a new window under load.
- The signing secrets are in the Prisma client's global `omit`; only the
  executor selects them.

| Env var | Default | Meaning |
| --- | --- | --- |
| `WEBHOOK_RETENTION_DAYS` | 30 | Events (with deliveries and attempts) older than this are deleted nightly |
| `WEBHOOK_RATE_LIMIT_PER_SECOND` | 10 | Requests per endpoint and second |
| `WEBHOOK_ALLOW_PRIVATE_TARGETS` | off | `true` lets http and private addresses through, for tests and e2e; only honoured where `APP_ENVIRONMENT` is `local`, `review` or `development` |

Not built yet: the mail to the creator and admins (`WebhookNotifier` logs for
now), the admin API and editor, the subscribe API, the Zapier app.
