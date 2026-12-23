---
paths:
  - "libs/*/api/**"
  - "apps/api-example/**"
  - "libs/nest-modules/**"
  - "libs/api/**"
  - "libs/newsletter/**"
  - "docker/dragonfly/**"
  - "package.json"
  - "pnpm-workspace.yaml"
---

# Gotchas — API

Load-bearing constraints that only matter when working on the API. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ New personal data in GraphQL: add it to the MCP privacy mode

AI applications read this API through `/mcp`. With the privacy mode on (the
default) they must not get data about a person. Nothing is blocked by itself:
the mode removes only what `PERSONAL_FIELDS` and `PERSONAL_TYPES` in
`libs/mcp/api/src/lib/graphql/denylist.ts` list.

**Adding or renaming a GraphQL field, argument or type** that can hold or find
a name, address, email, phone number, birthday, photo, note, fingerprint, or
free text that may repeat one (an error message, a mail subject, a CSV, a
`properties` list) → add it there in the same change. `Type.field`,
`Input.field`, `Enum.VALUE` and `Type.field(argument:)` all work. **A mutation
counts too** if it shows somebody's name or photo to others, takes away the link
that keeps a photo hidden, or tells whether a person exists.

**A new relation from a person to an `Image`** needs `rememberPortrait`
(`@wepublish/image/api`) where it is set, and a place in `NO_PORTRAIT` and
`isPortrait` (`image.service.ts`): the photo stays hidden when the person is
deleted.

**Then run `pnpm nx test mcp-api --skip-nx-cache`**, once `schema-v2.graphql` is
regenerated. Three specs decide:

- `privacy-surface.spec.ts` lists everything the privacy mode shows or accepts in
  `privacy-surface.txt` and fails on any new line. Read each one and decide: can
  it tell who a person is or what they wrote? Then it belongs into the denylist.
  Only the rest is accepted with `-u`. **Never run `-u` to get it green.**
- `schema-filter.spec.ts` fails on names that look personal (`NOT_PERSONAL`,
  `NOT_A_SEARCH_FOR_PEOPLE`, `REVIEWED_TEXT`, `HARMLESS_SORTS` hold the harmless
  ones with a reason) and on a new mutation without a level (`WRITE_MUTATIONS`).
- `schema-descriptions.spec.ts` fails on new GraphQL the AI can reach without a
  description (see [mcp.md](mcp.md)).

`PERSONAL_TYPES` takes output types only; for an input, list its fields.

---

### ⚠️ A new feature must work over MCP, not only in the editor

AI applications (We.Assist and others) steer the CMS through `/mcp`, with the
same GraphQL API the editor uses. They see only the schema and its
descriptions; nothing the editor does reaches them. A feature is done when an
AI can use it too:

- **Logic lives in the API.** Defaults, checks, sums or a sequence of calls
  that only the editor does are missing over MCP, and the AI gets them wrong.
- **Every new type, field, argument, enum value and mutation gets a
  `description`**: what it does, what it changes, the shape of a JSON value,
  and whether a list or JSON replaces the whole value (then: read it first).
  Small models act on these alone. When two mutations sound alike, each
  description says whom it is for and names the other (`createInvoice` makes
  no period, `renewSubscription` does; `createPaymentFromInvoice` is the
  reader's checkout, `markInvoiceAsPaid` the editor's), or the model picks by
  name and lands in a dead end.
- **A patch input is `PartialType(…, { omitDefaultValues: true })`**, or a
  left-out field is saved as its default.
- **Give every new mutation a level, and personal fields to the privacy mode**:
  see [mcp.md](mcp.md) (`schema-filter.spec.ts`) and the entry above.
- **When people call it differently from the type** (design → theme, colours),
  add the words to `libs/mcp/api/src/lib/graphql/search-words.ts`, so
  `get_schema` finds it.
- **A mutation that mails many people or changes what many get** (deleting
  something in use, switching an audience) needs `confirm`: a counter in
  `libs/mcp/api/src/lib/server/wide-changes.ts`, or `mail-sends.ts` for
  sends (see [mcp.md](mcp.md)).
- **Errors name the next step.** Each one costs the model a turn (about 10k
  tokens). A name or id that does not exist throws a `NotFoundException`
  saying how to find the right one, never `null` for a non-nullable field: the
  AI then reads only «Cannot return null» and guesses.
- **A new Tiptap node or mark** goes into `NODES`/`MARKS` in
  `libs/mcp/api/src/lib/server/rich-text.ts`, or MCP refuses texts with it.
- **A common task that needs several calls or a read-modify-write gets an MCP
  tool** in `libs/mcp/api/src/lib/tools`, with a spec (see [mcp.md](mcp.md)).
- Update `docs/mcp/README.md` and run `pnpm nx test mcp-api --skip-nx-cache`.

---

### ⚠️ PgBouncer refuses startup parameters it does not track

The cloud `DATABASE_URL` (postgres01:5432) goes through PgBouncer. It passes
only the parameters it tracks (`TimeZone`, `DateStyle`, `application_name`, …);
any other `-c` in the connection `options` fails **every** connection with
`08P01 unsupported startup parameter`, and with `ignore_startup_parameters` it
is silently dropped. `track_extra_parameters = statement_timeout` does not help:
Postgres does not report that parameter, so in transaction mode a shared server
connection loses or leaks it as soon as one client without it uses the pool.
So the API sends no `statement_timeout` (`DATABASE_STATEMENT_TIMEOUT_MS` stays
unset behind PgBouncer); the timeout comes from PgBouncer itself:
`* = host=… port=5433 connect_query='SET statement_timeout = 60000'`, which
every server connection gets, while migrations on 5433 stay without it
(measured on 1.26.1 with one shared server connection, 2026-12-17; `RELOAD`
applies it). `-c timezone=UTC` working proves nothing.

---

### ⚠️ Every Dragonfly key must start with `REDIS_KEY_PREFIX`

All media share database 0; a medium's user may only touch `<prefix>:*` /
`{<prefix>}:*` — anything else is `NOPERM`. `-@dangerous` is not enough:
`CLIENT PAUSE`/`KILL`, `DFLY`, `SCRIPT FLUSH`, `SCAN`/`RANDOMKEY` reach other
media, hence `-@admin -client -script -function -memory -pubsub -scan -randomkey
-dbsize` (verified on v2.0.0, 2026-10-01).

**Load-bearing:** `docker/dragonfly/users.acl` must match `redisacl_user` in
`application-configuration` (`modules/wepublish_app/dragonfly.tf`). The command
allowlist tests in `redis-dragonfly-connection.spec.ts` and `shared-store.spec.ts`
pin that our code only sends `GET`/`MGET`/`SET`/`INCR`/`PEXPIRE`/`DEL`/`PING`
under the prefix; a new command needs a look at the ACL first.

---

### ⚠️ Caches are `KvCacheModule.forFeature` profiles; only listed namespaces leave the process

Each cache is a `CacheModule.registerAsync` profile over one `TieredKeyvStore`.
Never use cache-manager's `stores: [...]` tiering, `wrap`, `clear` or
`nonBlocking` (see the cache-manager entry; `no-wrap.spec.ts`), and never
export `CACHE_MANAGER`. The store strips
`expires` before handing a value to Keyv, so Keyv never sends `DEL` for an
expired one (`keyv-contract.spec.ts`); `keyv` and `cache-manager` are pinned
exactly in the catalog because of it. Shared values are `val:…` keys; bump the
prefix whenever the payload format changes, or pods of two releases misread
each other. The API's shared namespaces are composed in
`apps/api-example/src/nestapp/shared-namespaces.ts`; `settings:*` throws at
boot (`shared-namespaces.spec.ts`). Values are JSON even in memory:
`Date`s and Prisma `Decimal`s survive, `BigInt`/`Map` do not. See the
[lib README](../../libs/kv-ttl-cache/api/README.md).

---

### ⚠️ A new write path must clear the cache it changes

Sessions, page data, articles, pages, authors, images, polls, readers'
comments and anonymous GraphQL answers are cached for 5 min — for logged-in
requests too. Writers call `NamespaceResets.reset(...)`,
`SessionCacheInvalidator` (user, role, session, peer token) or
`PublicContentCacheInvalidator` from `@wepublish/public-content-cache/api`
(`invalidate` for public changes, `invalidateDraft` for drafts,
`invalidateComments`); otherwise stale data shows until the TTL ends, in the
editor as well. Resets of `graphql:content` and `graphql:comments` are combined:
the first at once, later ones at most one every 2 s; namespaces the editor reads
(`content:*`, `navigations`) stay immediate. Website pages rebuild only through `WebsiteResetListener`, so
`PublicContentCacheModule` must stay imported by the API root, or resets
silently stop rebuilding them (`app.module.boot.spec.ts`). See the
[public-content-cache README](../../libs/public-content-cache/api/README.md).

Pinned by the `*session-cache*`, `*.cache.spec.ts` and `*content-cache*` specs;
a new write path needs its own test.

---

### ⚠️ Never let `@redis/client` resolve below 6.3.0

`class VerbatimString extends String` puts `String.prototype` into V8 dictionary
mode, and V8 never makes it fast again on its own. 6.3.0 fixes it in
`verbatim-string.js` (`Object.create(String.prototype)` store); 5.x and 6.0–6.2
do not. Benchmark with 5.12.1, Node 22.23, 2026-10-24:

| Workload | Not loaded | Loaded |
| --- | --- | --- |
| Website: Next ETag hash over a ~150 KB page | 2030 ops/s | 640 (32 %) |
| String methods (`toLowerCase`, `split`, `replace`, …) | 18870 | 13560 (72 %) |
| API: sha256 key + JSON round trip of an article | 1850 | 1820 (98 %) |

Nothing guards this — a regression here is silent. Any package that brings its
own older copy re-slows the process as soon as it loads.

v6 defaults both clients override: `RESP: 2` (no `HELLO 3` against the ACL),
`maintNotifications: 'disabled'`, `commandOptions: { timeout: undefined }`
(its 5 s timeout would beat our own and stop silent sockets from being dropped)
and `socket.keepAliveInitialDelay: 5000`.

---

### ⚠️ The Sentry packages must move as one, and must stay on 11+

[package.json](../../package.json) keeps `@sentry/nestjs`, `@sentry/nextjs`,
`@sentry/react`, `@sentry/profiling-node` and `@sentry/node-native` on one major; the ones the api and
media images ship are `catalog:` entries in
[pnpm-workspace.yaml](../../pnpm-workspace.yaml).

**Why 11+.** On 10 the API died on boot: `TypeError: Cannot redefine property:
Cron`. `@nestjs/schedule` 12 is ESM only, so its decorator exports are
non-configurable and shimmer cannot patch them. Sentry 11 dropped that
import-in-the-middle instrumentation (getsentry/sentry-javascript#22805).

**Why together.** `@sentry/profiling-node` pins `@sentry/node` exactly, so a
mixed set installs two `@sentry/node` copies with separate `__SENTRY__`
carriers. Bumping only nestjs + profiling-node did not compile: `Type
'Integration & { name: string; }' is not assignable to type 'Integration'` — a
v11 integration handed to a v10 `Sentry.init`. Nothing type-checks this; bump
them all together. `@sentry/node-native` (event-loop block detection) pins
`@sentry/node` exactly too, and its catalog entry is an exact version: a new
`^11.10.0` entry resolved to 11.23.0 and installed a second `@sentry/core`
beside the locked 11.10.0. Its worker thread sends the `EventLoopBlocked`
event itself, so the main thread's `beforeSend` never sees it.

v11 renames: `beforeSendSpan` gets a streamed span with `attributes`, not
`data`; `profilesSampleRate` became `profileLifecycle` +
`profileSessionSampleRate`; `withSentryConfig` moved to `@sentry/nextjs/config`
— a subpath export node10 `moduleResolution` cannot see, so every app needs
`moduleResolution: bundler`.

**Diagnostics-channel spans need a plain `node` process.** v11 instruments
`express`, `graphql`, `@nestjs/*`, `pg` and Prisma via diagnostics channels
injected by runtime module hooks. `sentryOrchestrionWebpackPlugin` (build-time
injection) builds clean and injects **nothing**, because `@nx/webpack`
externalizes node_modules. `enableRuntimeChannelInjection: false` silences the
_"Failed to register diagnostics-channel injection hooks"_ warning without
restoring spans, so it is deliberately unset.

Pinned by [libs/utils/api/src/lib/sentry/instrumentation.spec.ts](../../libs/utils/api/src/lib/sentry/instrumentation.spec.ts),
which guards the options shape but not the versions.

---

### ⚠️ Optional peers the bundle never names

`apps/<app>/package.json` lists what the webpack bundle `require()`s (see
[infrastructure.md](infrastructure.md)). Libraries that resolve an optional
peer at runtime — Nest's `loadPackage` / `loadAdapter`, `ApolloDriver`,
terminus's `import.meta.resolve` + `await import(...)` — never show up there,
so unless the peer is listed too, `pnpm deploy` leaves it out and the image
dies on boot with `No driver (HTTP) has been selected` or _The "<pkg>" package
is missing_. The API lists two such peers: `@as-integrations/express5`
(`@nestjs/apollo`) and `@nestjs/axios` (`@nestjs/terminus`).
`docker/check-runtime-deps.js` accepts a
listed package the bundle never loads when a loaded package declares it as a
peer (`peerDependencies` or `peerDependenciesMeta`), so they pass the check.

**Before adding a library that lazily resolves an optional peer** — grep it for
`loadPackage`, `assertPackages`, `loadAdapter`, `import.meta.resolve` and
`await import(` — add that peer to the app's `package.json` as well. Nothing
type-checks or tests this; only booting the image shows it.

---

### ⚠️ Root `sideEffects` must list the API's Sentry instrumentation

The root `package.json` marks every repo file side-effect free, so webpack
drops bare imports like `import '@wepublish/utils/api/sentry'` (api-example and
media `instrument.ts`). Dropping it compiles the import to `0;`, and the API
then boots without `Sentry.init`. It started being dropped with the dependency
bump in #3195 (webpack 5.108 → 5.112), and `docker/check-runtime-deps.js` then
failed the image build on the now-unused `@sentry/profiling-node`. The array form keeps
`libs/utils/api/src/lib/sentry/instrumentation.ts` and leaves everything else
tree-shakeable. **A new file loaded only by a bare import needs an entry here
too.**

---

### ⚠️ node:http has no `req.res` back-reference

Express assigns `req.res` (and `res.req`) on every request. Raw `node:http`
does not, and `@nestjs/platform-node` does not add it — `NodeRequest` only
extends `IncomingMessage`. Anything reaching the response through the request
silently stops working, and because the call sites were written
`req.res?.setHeader(...)`, the optional chain swallows it: no crash, just
headers that never get sent.

[api-token.strategy.ts](../../libs/api-token/api/src/lib/api-token.strategy.ts)
needs it, since a passport `validate()` gets the request and nothing else.
[responseBackReference](../../libs/api-token/api/src/lib/response-back-reference.ts)
restores the link and api-example installs it in `main.ts` before helmet.

**A unit test cannot catch this** — the existing strategy spec fakes
`{ res: { setHeader } }` and passes either way. Only an HTTP-level test on a
real `NodeAdapter` app shows it, which is what
[response-back-reference.spec.ts](../../libs/api-token/api/src/lib/response-back-reference.spec.ts)
does: one case asserts the link is *absent* without the middleware.

---

### ⚠️ `@nestjs/apollo` refuses the node:http adapter

`ApolloDriver.registerServer()` switches on `httpAdapter.getType()` and handles
exactly `express` and `fastify`. `@nestjs/platform-node` reports `node`, so the
whole API dies on boot with _No support for current HttpAdapter: node_ — the
error comes from `GraphQLModule.onModuleInit`, not from anything we wrote.

[libs/utils/api/src/lib/graphql/node-apollo.driver.ts](../../libs/utils/api/src/lib/graphql/node-apollo.driver.ts)
overrides `registerServer` to call the `protected registerExpress` directly.
That path only needs `getInstance().use(path, handler)` and Express-shaped
`req`/`res`, both of which platform-node provides, so Apollo runs unmodified on
top of it — `@as-integrations/express5` stays a runtime dependency.

**Drop the subclass once Apollo knows the adapter.** It depends on a protected
method, so a `@nestjs/apollo` bump can break it; the failure is loud and caught
by
[app.module.http.spec.ts](../../apps/api-example/src/nestapp/app.module.http.spec.ts).

---

### ⚠️ `block-content` injects anything from `article` or `page` through `forwardRef`

`libs/article/api` and `libs/page/api` import `@wepublish/block-content/api`,
and block-content imports them back. Every block-content provider that takes
`ArticleService`, `PageService` or `HOT_AND_TRENDING_DATA_SOURCE` therefore
uses `@Inject(forwardRef(() => …))` — see
[teaser-list.resolver.ts](../../libs/block-content/api/src/lib/teaser/teaser-list.resolver.ts)
and [block-tree-loader.ts](../../libs/block-content/api/src/lib/block-tree/block-tree-loader.ts).

Without it the class or token is still `undefined` when the decorator runs,
and the API dies at boot: `Nest can't resolve dependencies of the
BlockTreeLoader (EventService, ?, BlockTemplateDataloaderService)`. Whether
it dies depends on module load order: until 2026-10-07 the `ActionModule`
happened to import `ArticleModule` early enough to hide two missing
`forwardRef`s; deleting that module exposed both.

**Load-bearing:** the `forwardRef` wrappers. Removing or reordering a module in
`app.module.ts` can make a cycle that "worked" fail at the next start.

Guarded for `BlockTreeLoader` only: `block-tree-loader.spec.ts` starts with
`import './article.service';`, which enters the cycle from the article side and
reproduces the boot error in a unit test. A new injection site needs the same
trick or nothing catches it before `nx serve api-example`.

---

### ⚠️ A service with `@PrimeDataLoader` makes everything that injects it request-scoped

`@PrimeDataLoader(X)` property-injects the request-scoped dataloader `X`, so the
service (e.g. `SettingsService`) and every provider above it in the dependency
tree become request-scoped. Nest then skips their `@Cron`/`@Interval` with only
a startup warning (`Cannot register cron job … non static provider`) and never
calls their `onModuleInit`. On 2026-10-27 `PaymentMethodChangeService` injected
`SettingsService`, and the nightly periodic job silently stopped in every tenant.

Providers with a schedule or lifecycle hook read through Prisma, not through
such a service. Pinned by `app.module.boot.spec.ts` (`keeps every scheduled or
lifecycle-hooked provider out of request scope`), which walks the real module
graph and names each offender; the unit specs mock the dependencies away.

---

### ⚠️ The mail webhook answers 200 to a payload it cannot process — only a bad signature is a 401

[mail.webhook.ts](../../libs/mail/api/src/lib/mail.webhook.ts) catches every
error after `webhookForSendMail` and still returns 200; a
`MailWebhookSignatureError` becomes 401. Returning 500 looks more honest but
is wrong for every provider we have or plan: Mandrill and Mailgun retry on 5xx
and fail the same way again, and Brevo retries only 429/timeouts and **drops
the event for good** on any other answer (verified in Brevo's retry docs,
2026-10-11), so a 500 would lose a bounce forever. Evidence stays in our log,
and the nightly `MailLogSyncService` poll reconciles what a webhook missed.

**Load-bearing:** the `catch` that logs and falls through to
`res.status(200)`, and the `instanceof MailWebhookSignatureError` → 401 branch.
Providers must throw `MailWebhookSignatureError`, not a plain `Error`, for a
failed signature.

Mandrill checks the URL while a webhook is being **created** with an empty
batch (`mandrill_events=[]`) signed with the fixed key `test-webhook` — the
webhook's own key does not exist yet. The Mailchimp provider lets exactly that
through; refusing it makes Mandrill reject the webhook URL.

Pinned by `libs/mail/api/src/lib/mail.webhook.spec.ts` ("refuses a call that
does not come from the provider", "answers 200 to a payload it cannot handle").

---

### ⚠️ The letter sheet keeps `@page { margin: 0 }`; stationery space comes from the table spacers

`composeLetter` (`libs/letter/api/src/lib/letter-renderer.ts`) positions the
Pingen address window absolutely at 60mm from the sheet top and puts the
header/footer bands in `position: fixed` boxes. Space for the bands on every
page is reserved by the `thead`/`tfoot` spacer rows of the `.flow` table, which
Chromium repeats per page, and page 1's body offset is reduced by the header
spacer so the text still starts at 90mm.

Reserving the bands with `@page` margins instead moves the address window by
the top margin and Pingen rejects the letter; a fixed box offset into the
margin area is clipped by Chromium. The band cap of 40mm (`LAYOUT_BAND_MAX_MM`)
keeps a header out of the franking zone, whose bottom edge is at 87.5mm.

The same spacers are the page margin of every page: they are never lower than
`PAGE_MARGIN_MM` (20mm), also without stationery or with a band of height 0.
At 0 a letter running onto a second page started at the very edge of the sheet
there, which Pingen holds back («Validation failed»).

A body wider than the 170mm column makes Chromium shrink the **whole page** to
fit the paper, address window included: a letter reusing a 780px mail body
printed its address at 20.4/55.9mm instead of 22/60mm and Pingen flagged the
placement (reflekt, 2026-12-14). `.sheet` clips (`overflow: clip`), so nothing
can widen the page, and `.content` fits authored tables and images into the
column. `max-width` alone does not shrink a table with a fixed width, hence
`width: auto` on tables without a percentage width. A blanket `width: auto`
would collapse full-width (`100%`) tables to their content.

**Load-bearing:** `margin: 0` in the `@page` rule, the thead/tfoot spacer rows
and their floor, `CONTENT_TOP_MM - headerSpace` for the body padding, and the
`.sheet` clip plus the `.content` width rules.

Pinned by `libs/letter/api/src/lib/letter-renderer.spec.ts`.

---

### ⚠️ A `MailchimpSyncError` row takes its user out of every Mailchimp sync

The nightly sync skips every user with a row for the config, whatever the
error and however old ([mailchimp-sync.service.ts](../../libs/membership/api/src/lib/mailchimp-sync/mailchimp-sync.service.ts),
`getRecentSyncErrorUserIds` — nothing makes it "recent"). Rows only go away when
someone deletes them in the editor's sync error list.

The email-change hook used to record one whenever Mailchimp refused the rename,
including when the user had signed up with the new email. That user then
dropped out of the sync for good, with two stale contacts (found on hauptstadt,
2026-10-09). Record an error only for a state a person has to resolve, and
handle the expected Mailchimp answers instead.

Mailchimp renames only `subscribed` contacts, and not onto an email that an
active, archived or even permanently deleted contact still has: all give
`400 Invalid Resource`, with the reason only in `errors[].message`, e.g.
`"…" is already in this list with a status of "Deleted".` Removing the
existing contact cannot make room; renaming it away first does, which is why
the hook moves it to `moved-<contact_id>@wepublish.ch` before archiving it
(`example.com` is rejected as invalid). All verified against the hauptstadt
audience on 2026-10-09.

Nothing guards the skip itself — a user missing from the sync shows up only in
that error list.

---

### ⚠️ `@Feature` is a plain guard, not `OneOf` — and `useFeature` starts at false

[feature.decorator.ts](../../libs/features/api/src/lib/feature.decorator.ts)
uses `UseGuards(FeatureGuard)`, unlike `@Permissions`, `@Authenticated` and
`@Settings`, which all add to `OneOf`.

`OneOf` passes when **any** listed guard passes, so a feature check added to it
would be skipped whenever the user has the permission. That is every admin:
`addPredefinedPermissions` gives the admin role all of them. A method-level
`UseGuards` runs after the global guards and adds an AND.

In the editor, `useHasPermission` answers `true` while the roles are loading.
`useFeature` deliberately answers `false` until the `features` query is back,
so an unreleased menu item never flashes in.

**Load-bearing:** the `UseGuards` in `Feature()`, and the `?? false` in
`useFeature`. Wrapping either in the permission pattern opens unreleased
features to every admin, or briefly to everyone.

Pinned by `feature.guard.spec.ts` and `featureContext.spec.tsx`.

---

### ⚠️ Guards do not run on `@ResolveField`

`GraphQLModule` is set up without `fieldResolverEnhancers`, so `@Permissions`,
`@Authenticated` and `@Feature` on a field resolver do nothing, silently. A new
field that needs protection has to check in its body.

**Do not "fix" `draft` and `pending` of articles and pages this way.** Their
`@Permissions` looks like a forgotten guard, but reading them without an account
is intended: external reviewers do, and the editor's preview button needs them
for people who only have `CAN_PREVIEW`.

---

### ⚠️ cache-manager 7: TTLs are milliseconds, `max` is ignored, tiers don't backfill

`CacheModule.register({ttl, max})` without `stores` builds a plain Keyv `Map`.
`ttl` is in **milliseconds**: the media server's old `259200` was meant as 3 days
but gave 4.3 min, so nearly every image went back to R2. `max` is silently
dropped, so the map grew with every variant ever requested.

Layered `stores: [memory, redis]` don't work as a two-level cache either
(`cache-manager/dist/index.mjs` `get`):
- A hit in a later store is never copied into an earlier one, so every replica
  would ask Redis on every request.
- `nonBlocking` races the stores. The memory store answers `undefined` first
  and Redis is never asked.

`TieredKeyvStore` (`libs/kv-ttl-cache/api`) is the two-level cache instead:
one store per cache that reads memory, then Dragonfly, and copies hits back.

---

### ⚠️ The newsletter renderer is shared, and several things keep it working

`libs/newsletter/email` draws the Puck canvas *and* the mail. Load-bearing:
`renderNewsletter` lives behind `@wepublish/newsletter/email/render`, outside
the barrel, so the editor bundle never pulls in `react-dom/server`; and
`apps/api-example/tsconfig.app.json` sets `jsx: react-jsx`, or the API build
fails on the lib's TSX. The editor loads
the newsletter routes with `React.lazy`: Puck's stylesheet `@import`s a font
from rsms.me, and eagerly bundled it held up every editor page. Mail
images are asked for as `format: 'jpeg'` (png/gif kept): the media server's
default WebP is an empty frame in Outlook. `format` is deliberately not in the
GraphQL `ImageTransformation`, so the public API cannot multiply cached variants.

Pinned by `render.spec.tsx`, `newsletter-render.service.spec.ts`,
`media.service.spec.ts` and `novaMediaAdapter.spec.ts`; Nx's
`enforce-module-boundaries` rejects any static import of the lazy-loaded
`newsletter-editor` in the editor app. The renderer's runtime packages (`react`,
`react-dom`, `@react-email/components`, and `tslib`, because the API's webpack
gives `.tsx` to ts-loader with `importHelpers`, not swc) must stay in
`apps/api-example/package.json` — see [infrastructure.md](infrastructure.md).

---

### ⚠️ Cancelling an unsent renewal invoice does not make the nightly job create it again

`PeriodicJobService.createRemoteInvoice`
(`libs/membership/api/src/lib/periodic-job/periodic-job.service.ts`)
hard-deletes the we.publish invoice — payment, `subscriptionPeriod`,
`invoiceItem`, invoice, in that order — when the payment provider could not
create its side of it.

`getActiveSubscriptionsWithoutInvoice` (`subscription.service.ts`) requires not
only no open invoice but `periods: { none: { startsAt: { gt: runDate } } }`.
The invoice's period starts in the future (the invoice is created up to 90 days
ahead), so `canceledAt` alone keeps the subscription excluded until `paidUntil`,
and `getNextPeriod` then continues after the orphaned period: a whole
periodicity of coverage is skipped.

**Load-bearing:** all four deletes. `SubscriptionPeriod.invoiceID` has no
cascade and `InvoiceItem.invoiceId` is `SetNull`, so each must go explicitly,
as `upgrade-subscription.service.ts` does.

Pinned by `periodic-job.service.spec.ts` («removes the invoice when the
provider could not create it»).

---

### ⚠️ A mail flow's earliest day depends on the flow alone

`daysAwayFromEnding` has two lower limits (`SubscriptionFlowService.earliestDay`):
the **default flow** is fixed at −25 (`DEFAULT_FLOW_EARLIEST_DAY`), because every
subscription may fall back to it; a **member plan's flow** follows the shortest
periodicity in its own conditions (`EARLIEST_INVOICE_DAY` in
`libs/utils/api/src/lib/earliest-invoice-day.ts`: monthly −25 … yearly −360).
Do not make the default flow's limit depend on what member plans offer: a plan
change could then make a saved flow wrong after the fact. That was tried and
taken out again. The clamp in `createInvoice` (periodic job) stays as a safety
net for legacy data.

---

### ⚠️ A subscription's flow is looked up in two places, in a fixed order

Plan flow → flow for all plans (`allMemberPlans`) → default flow. The order is
implemented twice in `subscription-event-dictionary.ts`: in memory in
`getActionsForSubscriptions` and as queries in `getSubscriptionTemplateAction`.
Change both. A non-default flow with neither a `memberPlanId` nor
`allMemberPlans` is an orphan of a deleted plan: `initialize()` throws on it and
no message goes out, so "all plans" must never be modelled as "plan empty".
Overlap is only refused within a kind (`filterHasOverlap`). An empty condition
means "matches nothing" on a member plan's flow but "any value" on a flow for
all plans (which needs at least one condition); every place that matches
conditions has to make that distinction.
Inactive flows (`active = false`, never the default flow) are skipped by both
lookups and by the overlap check; switching one on runs the overlap check.
`SubscriptionFlowService.countSubscriptions` is the one count rule: running
subscriptions plus those ended within the flow's latest event day, minus what
an earlier tier takes (by conditions, not by its day). The counts add up to
the subscriptions that can still get a message, not to all of them: an ended
subscription past its own flow's last day counts nowhere, though the default
flow would still message it with that flow off. So switching a flow can move
the sum (29 → 30 on review02, 2026-11-23); that is correct. Don't count
elsewhere.

### Login codes are on only with the feature *and* the setting

`LoginCodeService.isEnabled()` is the one answer: the `login-code` feature
(One gives it to a medium whose website has the `/code/<code>` page — only
`apps/zwoelf` so far) and the medium's own `loginCodeEnabled` setting. Clients
never read the setting themselves: the login page, the editor's user panel and
the placeholder list ask the public `loginCodeEnabled` query. Templates show a
code with `{{purlCode}}` and `{{purlQr}}`; there is no `{{purl}}` (a link is
written as `…/code/{{purlCode}}`).

### ⚠️ A restricted session is refused everywhere unless the handler says otherwise

A session from a login code (`/code/<code>`) is `restricted` until it confirmed an
email address **itself** (`Session.emailConfirmedAt`; the account's
`emailVerifiedAt` does not count: someone else may hold the same letter).
`RestrictedSessionGuard` refuses it on every handler that is not `@Public`,
`@Permissions` ones included.

- A handler the account setup needs gets `@AllowsRestrictedSession()`. The
  list is pinned in `app.module.boot.spec.ts`; extending it hands the handler
  to whoever holds a letter, so do it on purpose.
- The guard does not look at `@Public` handlers. One that acts under the
  signed-in reader's name never reads the session with `userSessionOf`. If a
  guest may do the same (comment, rate, vote), use `unrestrictedUserSessionOf`:
  a restricted session goes on as a guest. If there is no guest path
  (subscribing without naming a user), use `fullUserSessionOf`, which refuses
  with `SESSION_RESTRICTED`. The website shows that code untranslated.
- The website never redeems a code or confirms an address on a plain GET: mail
  scanners open every link. Both happen from the browser, on a click or in an
  effect.

---

### ⚠️ Nobody grants or touches more than they hold

`PermissionCeiling` (`libs/user/api`) refuses `createUser`/`updateUser` with a
role whose permissions the caller lacks (`GRANTS_PERMISSIONS_NOT_HELD`), and
`updateUser`, `resetPassword`, `deleteUser`, `resetUserTotp`,
`updateUserRole`, `deleteUserRole` on an account or role holding more
(`HOLDS_PERMISSIONS_NOT_HELD`); `createUserRole`/`updateUserRole` only with
held permissions. Without it `CanCreateUser` makes itself admin. Only ids in
`AllPermissions` count, so stale ids block nobody. The editor greys out roles
it may not grant (`permissionsNotHeld`, `@wepublish/permissions`). A new
mutation that hands out roles or changes accounts needs the same check.
Pinned by `permission-ceiling.spec.ts` and
`totp.resolver.permission-ceiling.spec.ts`.

---

### ⚠️ A navigation link's `type` is stored in both cases

GraphQL reads the enum as `External`, but `NavigationLinkInput.type` is a
string, and the editor sends back what it read. So `navigations.links.type`
holds `External` and `external`. `NavigationLinksDataloaderService` lowercases
on reading, `NavigationService` on saving; a raw `External` makes every query
that asks for `type` fail. Read links only through the dataloader.

---

### ⚠️ API code must not import `@tiptap/html`

The bundle `require()`s externals, and `require('@tiptap/html')` gets the
browser build: `generateJSON can only be used in a browser environment`. That
broke the event import from the tiptap switch until 2026-12. Vitest imports it
as the server build, so no spec catches it. `@tiptap/html/server` works but
builds a happy-dom window per call: AgendaBasel's 939 events took 3–5 s of
blocked event loop and +300 MB. Build the Tiptap JSON directly, like
[kulturagenda-parser.ts](../../libs/event/import/api/src/lib/import/kulturagenda-parser.ts);
api-example no longer lists `@tiptap/html`.
