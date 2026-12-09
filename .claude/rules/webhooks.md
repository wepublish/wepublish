---
paths:
  - "libs/webhook/**"
---

# Outgoing webhooks

`libs/webhook/api` (`@wepublish/webhook/api`) sends signed event notifications
in the [Standard Webhooks](https://www.standardwebhooks.com) format. **Each
message is sent once, right after the business action, and nothing waits for
it.** There is no retry and no queue that survives a restart (both are meant
to come back later through a Dragonfly queue); what was sent and how it went
is in the delivery log, and `webhook-id` = `msg_<event id>` stays the same if
staff send a message again. Feature `webhooks` is the kill switch: off,
nothing is sent and nothing is recorded.

- **Business code uses `@Webhook`, never the sender.** Put it on the method
  that performs the action:
  `@Webhook('user.created', { after, before?, dedupeKey?, subject? })`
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
  details. Name and email are added at send time for endpoints with
  `includePersonalData` (`buildWebhookMessage`) and are never stored.
- **`dedupeKey` names the fact.** The event row is written before sending
  with a unique key, so a fact reported twice (a payment callback that runs
  again) is sent once. Use it wherever a method can run twice for one fact.
- **`WebhookSender.dispatch`** writes nothing while no active endpoint
  subscribes; otherwise the event row, then per endpoint the access check, a
  delivery row, and the send on an in-memory lane per endpoint (4 requests at
  once, 5 000 waiting at most). It resolves when the sends are started.
  `idle()` resolves when all are answered: specs await it.
- **An endpoint is paused** when its creator may no longer read what it
  sends (`WebhookEndpointAccess`), and **switched off** when the receiver
  answers `410` or has accepted nothing for five days. A paused or
  switched-off endpoint gets nothing and nothing is kept for it.
- **One timeout:** `WEBHOOK_TIMEOUT_MS` (15 s, `webhook-http-client.ts`), from
  connecting to the last byte read.
- **Every request goes through `outgoing-request-guard.ts`** (https, ports
  443/8443, public unicast addresses only, connect to the checked IP, no
  redirects). Do not add a second way to send.
- **The nightly retention** deletes old events and marks deliveries a restart
  left `pending` as failed.
- **The lib imports no domain lib** (domain libs import it); it reads through
  `PrismaClient`. The specs use `testing/fake-webhook-prisma.ts` and assert
  on the rows, not on calls.
- The signing secrets are in the Prisma client's global `omit`; only the
  sender selects them.

| Env var | Default | Meaning |
| --- | --- | --- |
| `WEBHOOK_RETENTION_DAYS` | 30 | Events (with deliveries and attempts) older than this are deleted nightly |
| `WEBHOOK_ALLOW_PRIVATE_TARGETS` | off | `true` lets http and private addresses through, for tests and e2e; only honoured where `APP_ENVIRONMENT` is `local`, `review` or `development` |

Not built yet: retries and a queue that survives a restart, the mail to the
creator and admins (`WebhookNotifier` logs for now), the admin API and
editor, the subscribe API, the Zapier app.
