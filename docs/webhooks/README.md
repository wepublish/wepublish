# Receiving We.Publish webhooks

A webhook is an HTTPS `POST` that a We.Publish instance sends to your system
when something happens: an article is published, a subscription is paid. The
format is [Standard Webhooks](https://www.standardwebhooks.com), so the
verification libraries published there work as they are.

An editor with the right to manage webhooks sets one up under **Settings →
Webhooks**: your address, the events you want, and whether messages may carry
names and email addresses. They get a signing secret (`whsec_…`) once and pass
it to you.

## The request

```http
POST /your/path HTTP/1.1
content-type: application/json
webhook-id: msg_0193a1c2b4c57d6e8f708192a3b4c5d6
webhook-timestamp: 1796698800
webhook-signature: v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=

{"type":"invoice.paid","timestamp":"2026-12-08T09:00:00.000Z","data":{…}}
```

- `type` names the event, `timestamp` says when it happened, `data` is
  described per event below.
- Your address has to use https and resolve to a public address. Redirects
  are not followed.

## Verify every request

Check the signature before you trust the body, and check it against the
**raw** body, not a re-serialised one.

```ts
import { Webhook } from 'standardwebhooks';

const webhook = new Webhook(process.env.WEPUBLISH_WEBHOOK_SECRET);

app.post('/hooks/wepublish', express.raw({ type: 'application/json' }), (req, res) => {
  let message;

  try {
    message = webhook.verify(req.body, req.headers);
  } catch {
    return res.status(400).end();
  }

  // … handle `message`, then:
  res.status(204).end();
});
```

The library also refuses a `webhook-timestamp` more than five minutes from
your clock, which keeps a captured request from being replayed later.

While a secret is being replaced, `webhook-signature` carries two signatures
separated by a space, one per secret, for 24 hours. The libraries accept the
request if either matches, so you can switch to the new secret at any point
in that day.

## Answer quickly, work later

Answer with any `2xx` within 15 seconds; the body is ignored. Put the message
on a queue of your own and do the work after you have answered: a slow
answer counts as a failure, and a failed message is not sent again by
itself.

## What you have to cope with

- **The same message can arrive more than once.** An editor can send any
  delivery again, and `webhook-id` is identical each time: remember the ids
  you have handled and skip repeats.
- **A message can be missing.** Each one is sent once. If your system is down
  or answers with an error, the delivery is logged as failed and waits for an
  editor to send it again.
- **Messages are not ordered.** A redelivery of an older message can arrive
  after a newer one. Use `timestamp` and the dates in `data`, and where it
  matters read the current state from the API.
- **Messages carry ids, not content you can rely on forever.** Personal data
  is absent unless the webhook was set up to include it; then `data.user`
  holds `firstName`, `name` and `email` as they are at the moment of sending,
  or `null` once the user is deleted.

## Failures

Anything but a `2xx` (including a timeout) is a failure. There are no
automatic retries yet: the delivery is logged as failed with your answer, and
an editor can send it again from the delivery log, one by one or all failed
ones of a webhook at once.

- **`410 Gone` unsubscribes you**: the webhook is switched off and nothing
  more is sent.
- A webhook that has not delivered anything for five days is switched off.
  An editor can switch it on again and send again what failed.
- While a webhook is paused or switched off, nothing is sent and nothing is
  kept for it: what happens in that time does not reach you later.
- When a webhook is paused or switched off by the system, its creator gets
  an email, and so does everyone chosen for it under "Who is told" in the
  editor. If none of them is around any more, everyone who may manage
  webhooks gets it.

Deliveries are kept for 30 days by default; within that time an editor can
send any of them again.

## Events

The editor's **Settings → Webhooks → Events** page shows the exact fields of
each event with an example; it is generated from the same definitions the
sender validates against. Ignore fields you do not know: events can gain
fields over time.

| Event | Fires when |
| --- | --- |
| `user.created` | A user account was created: by signing up, by a first single sign-on login, or by staff. |
| `article.published` / `page.published` | Something that was not public became public: the first publication, or again after it had been unpublished. A new version of something already public does not fire. A scheduled publication fires when it is scheduled, with its future `publishedAt`. |
| `article.unpublished` / `page.unpublished` | Something public was taken offline: unpublished or deleted. |
| `subscription.created` | A subscription was created, with its first invoice. It is **not paid yet**. Imported subscriptions do not fire. |
| `subscription.activated` | The first period of a subscription was paid. Once per subscription. |
| `subscription.renewed` | A further period was paid. Once per paid invoice. |
| `subscription.cancelled` | **A cancellation was recorded.** It takes effect on `effectiveDate`, which is often in the future (the end of the paid period), and nothing fires when that day comes. `reason` says why (`userSelfDeactivated`, `invoiceNotPaid`, `userReplacedSubscription`, `chargeback`, `expired`, `none`). |
| `subscription.reactivated` | A recorded cancellation was lifted: by staff, by the subscriber, by a late payment, or because an upgrade was reverted. |
| `invoice.paid` | An invoice was paid. `subscriptionId` is `null` for a one-off purchase. Once per invoice. |
| `gift_code.purchased` | A gift code that was bought has been paid and issued. Codes created by staff do not fire. The message never carries the code. |
| `gift_code.redeemed` | A gift code was redeemed; `action` says whether it started a subscription, extended one or paid an open invoice. |

To know whether someone has access right now, do not replay these events:
ask the API. The events tell you when to ask.

## Loading more after an event

A message names what it is about by id. To get the rest (the plan of a
subscription, the address of a user), ask the GraphQL API at `/v1` with an
API key: `Authorization: Bearer wep_…`. The key only reads what its
permissions allow and what the editor who created it may still read.

| Query | Permission | Gives you |
| --- | --- | --- |
| `subscription(id:)` | `CAN_GET_SUBSCRIPTION` | Plan (`memberPlan { name }`), payment method, periodicity, `startsAt`, `paidUntil`, `deactivation`, `properties`, and `firstPrintIssueFrom`: the day from which the subscriber gets the printed issues. |
| `user(id:)` | `CAN_GET_USER` | `firstName`, `name`, `email`, `address` (company, street, number, addition, zip code, city, country), `properties`. |
| `printIssues` | `CAN_GET_PRINT_ISSUES` | Every print issue with `label`, `title` and `issueDate`. The first printed issue of a subscription is the earliest one with `issueDate` on or after `firstPrintIssueFrom`. |

`subscription { user }` only carries the public part of a user, without
email and address; read those with `user(id:)` and the event's `userId`.
The Zapier app does exactly this in its steps "Find Subscription" and
"Find User".

## Testing

**Send test event** in the editor posts the example of an event type to your
address, signed like any message. The ids in it do not exist. Nothing in the
message marks it as a test, so point a test webhook at a system that does not
act on it.

## Registering an endpoint from software

An integration that sets up its own webhook (Zapier does) needs no editor to
do it. It needs an API key with the permission `CAN_MANAGE_WEBHOOKS`, the
read permission of each event it wants (`CAN_GET_ARTICLE` for
`article.published`, and so on; the Events page lists them), and
`CAN_GET_USER` if messages should carry names and email addresses. Keys are
created in the editor under **Settings → API Keys**.

```http
POST /webhooks/subscriptions HTTP/1.1
Host: api.example.ch
Authorization: Bearer wep_…
Content-Type: application/json

{"targetUrl":"https://hooks.example.com/abc","eventType":"article.published","includePersonalData":false}
```

```http
HTTP/1.1 201 Created

{"id":"ep_0193a1c2…","secret":"whsec_…"}
```

- One subscription carries one event type. Subscribe once per type.
- `secret` is the signing secret. It is returned here and never again.
- `DELETE /webhooks/subscriptions/<id>` removes the subscription and answers
  `204`. A key can only remove what it registered itself; anything else is
  a `404`.
- `401`: no key, or one that is unknown, expired, revoked or blocked. `403`:
  the key lacks a permission, or webhooks are switched off for this
  publication. `400`: the body or the address is not acceptable; `message`
  says why.
- The subscription sends for the key. When the key expires or is revoked, or
  loses a permission the subscription needs, sending is paused until someone
  resumes it in the editor. Nothing is kept for it in the meantime.

Two GraphQL queries on the same API, with the same key, help an integration
set itself up. Both need `CAN_GET_WEBHOOKS`.

```graphql
query {
  webhookConnection { instanceName keyName }
}
```

answers only on a We.Publish API where webhooks are on, so it is the check to
make before storing a key; the two names label the connection.

```graphql
query {
  webhookEventSamples(type: "article.published", includePersonalData: false) {
    id type timestamp data
  }
}
```

returns up to three recent messages of a type as a subscription of this key
would receive them (`id` is the `webhook-id` header), for mapping fields
against real data. Only messages that were sent to some webhook can be shown:
until then it returns one example with the id `msg_example`.
