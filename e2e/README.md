# E2E tests (Playwright + playwright-bdd)

Gherkin journeys in `features/`, step definitions in `steps/`, test-data and
fake-service helpers in `support/`. Read-only checks run anywhere; journeys
that write data, read mail or pay are **skipped with a reason** unless the
target provides those capabilities.

## Targets: which app, which deployment

Two applications are tested, each a Playwright project with its own feature
folder (steps are shared):

| Project   | Features             | Tests                                     |
| --------- | -------------------- | ----------------------------------------- |
| `website` | `features/website/`  | a tenant website (`apps/<tenant>`)        |
| `editor`  | `features/editor/`   | the editor (`apps/editor`) of that tenant |

`E2E_APP` picks the tenant, `E2E_ENV` the deployment; the website, editor and
API URLs follow from the deploy workflows' conventions
(`support/targets.ts`, printed as `E2E target: …` at the start of every run):

| `E2E_ENV`         | Website                                        | Editor                                | API                                |
| ----------------- | ---------------------------------------------- | ------------------------------------- | ---------------------------------- |
| `local` (default) | `localhost:<serve port in project.json> + 1000` | `localhost:3010`                      | `localhost:4010`                   |
| `review`          | `review<N>.wepublish.works`                    | `editor-review<N>.wepublish.works`    | `api-review<N>.wepublish.works`    |
| `staging`         | `custom_domain` or `<app>.wepublish.works`     | `editor-<app>.wepublish.works`        | `api-<app>.wepublish.works`        |
| `production`      | `custom_domain` or `<app>.wepublish.cloud`     | — (set `E2E_EDITOR_URL`)              | `api-<app>.wepublish.cloud`        |

`review` needs `E2E_REVIEW_SLOT` (the N of the PR label `review_<N>_<app>`;
a slot hosts one app at a time). `BASE_URL`, `E2E_EDITOR_URL` and
`E2E_API_URL` override any of the three. `E2E_APP` defaults to
`website-example`; only tenant apps (Next.js or TanStack Start) are accepted
(not `wepublish-site`).

```sh
pnpm run e2e tsri                                         # tsri website + editor, local
pnpm run e2e tsri --only website                          # tsri website only
pnpm run e2e tsri --dev                                   # same, on `next dev` (hot reload)
pnpm run e2e:dev tsri                                     # start:docker, then --dev --ui
pnpm run e2e editor                                       # editor only (still serves the website)
pnpm run e2e tsri --environment staging                   # both apps of tsri on staging
pnpm run e2e tsri,bajour                                  # one run per tenant
pnpm run e2e bajour --environment review --review-slot 3
pnpm run e2e tsri --environment production --grep @smoke
pnpm run e2e -- --grep @app:tsri                          # only tsri-specific scenarios
pnpm run e2e:report                                       # HTML report
```

Leading comma-separated words are targets: a tenant name sets `E2E_APP` and
selects its website and editor projects (the editor talks to the tenant's
API); `editor` alone selects only the editor; without targets both projects of
`E2E_APP` run. `--only website|editor` replaces the selection — not
Playwright's `--project`, which Nx's `run` swallows. Locally the website is
served for the editor too: editor scenarios check what readers see. UI mode
(`--ui`) shows only the first project (website) until you tick `editor` under
Projects in its sidebar; it remembers the choice. `--app`, `--environment` and
`--review-slot` are shorthands for `E2E_APP`, `E2E_ENV` and
`E2E_REVIEW_SLOT` (`run.ts`); every other flag goes to
`playwright test`. It is `--environment`, not `--env`: Nx's run-commands owns
`--env`.

**Tenant-specific scenarios** carry `@app:<name>` (several allowed). They run
only when `E2E_APP` is one of them and skip otherwise; untagged scenarios are
generic and run for every tenant. Keep generic scenarios free of tenant copy.

The `E2E_` prefixes are deliberate: `pnpm run e2e` goes through Nx, which
loads the root `.env`, and that file sets `API_URL` / `EDITOR_URL` for local
development.

## Capabilities

| Env var / condition                                           | Enables                 | Notes                                                       |
| ------------------------------------------------------------- | ----------------------- | ----------------------------------------------------------- |
| an API URL for the target                                     | `@mutating`, `@payment` | GraphQL at `/v1`                                            |
| `E2E_API_TOKEN` _or_ `E2E_ADMIN_EMAIL` + `E2E_ADMIN_PASSWORD` | data factories          | defaults to the seed admin `dev@wepublish.ch` / `123`       |
| `E2E_ALLOW_MUTATION` not `false`                              | `@mutating`             | on by default outside production; `false` opts out          |
| `E2E_ENV` is not `production`                                 | `@mutating`, `@payment` | production is never written to; it has no simulated payment |
| `MAILPIT_URL`                                                 | `@mail`                 | set (and mailpit started) by local runs                     |
| `E2E_IMAP_USER` + `E2E_IMAP_PASSWORD`                         | `@mail`                 | a real mailbox, Ethereal on review; Mailpit wins if both set |
| `E2E_RESEND_API_KEY` + `E2E_RESEND_DOMAIN`                    | `@inbound-mail`         | mail from outside servers (bexio) on the Resend domain      |
| `E2E_BEXIO_API_TOKEN` and not `production`                    | `@bexio`                | the bexio **test** company the target's provider writes to  |
| `E2E_PINGEN_CLIENT_ID` + `_CLIENT_SECRET` + `_ORGANISATION_ID`, not `production` | `@letter` | a Pingen account; the letter provider is set to its staging environment |
| `E2E_MAILCHIMP_API_KEY` + `_LIST_ID` + `_INTEREST_ID`        | `@mailchimp`            | a real test audience (no fake); never production            |
| `E2E_LOAD_READERS` (`<mail>/<letter>`), not `production` or `staging` | `@load` | the renewal load test; see below                            |

Every scenario carries a domain tag (`@auth`, `@paywall`, …) and the
capability tags it needs. The `capabilities` fixture compares them with the
target and calls `test.skip(…, 'needs MAILPIT_URL, …')` when one is missing.
The skip happens per test, after the run has migrated, seeded and started the
local stack. A local `--grep` that only matches skipped scenarios still takes
the full cold start (~1 min) and then reports `skipped`, not `passed`. Read the
skip reason in the report (`pnpm run e2e:report`).

## Test data and fakes

- **`data` fixture** (`support/factories.ts`) creates readers, articles,
  paywalls and subscriptions through the GraphQL API and deletes them after
  the scenario, in reverse order, best effort (failures are logged as
  `[e2e] could not clean up`). Names come from faker seeded by the scenario
  title; slugs and emails carry a run id (`e2e-<timestamp>-w<worker>-<n>`,
  `e2e+<runId>@example.test`) so leftovers are easy to find.
- **Named entities:** Gherkin calls things by a quoted alias
  (`a paywalled article "Paid story"`); the step stores the entity under that
  alias and later steps look it up with `data.get('article', alias)`.
- **`inbox`** (`support/inbox.ts`) polls for a mail to an address: Mailpit
  (`support/mailpit.ts`) when `MAILPIT_URL` is set, otherwise an IMAP mailbox
  (`support/imap-inbox.ts`, Ethereal on review). `extractLink` pulls a link
  out of it. **`inboundInbox`** (`support/resend-inbox.ts`) is the same for
  mail from outside servers, e.g. bexio's own invoice mails; using it skips
  the scenario once `E2E_RESEND_DAILY_BUDGET` (90) mails arrived today.
- **`bexio`** (`support/bexio.ts`) reads the bexio test company: the invoice
  the provider created for a we.publish invoice (`api_reference`), and its
  status. Invoices a scenario records in `ctx.bexioInvoices` are canceled
  afterwards; the contacts bexio got stay. `pdf(id)` downloads the invoice
  pdf the way the provider does for We.Publish's own delivery. Unit specs of
  this support code: `pnpm nx test e2e`.
- **Mail attachments:** `Mail.attachments` (filename, type, bytes) from
  Mailpit and IMAP; the Resend inbox does not read them.
- **Letters** have no fake: `@letter` scenarios point the tenant's letter
  provider at Pingen's **staging** environment with `autoSend` off (nothing
  is printed) and keep it so, as the secret cannot be read back. The check is
  the reader's mail log (`mailLogs`, channel `letter`): a `providerLetterID`
  and the address. The renewal journey (`bexio-renewal.feature`) also
  switches the bexio provider to `bexio_invoiceMailByWePublish` and the
  plan's invoice-creation interval to `sendAsLetter`, restoring both
  afterwards (`@mode:serial`), and needs the features
  `editor-renewal-provider-invoice`, `paper-letters` and `paper-letter-flow`
  on the target (it skips with the missing ones named). Its second scenario
  switches the setting off, so bexio emails the renewal invoice itself, and
  reads that mail in the Resend inbox like the checkout journey
  (`@inbound-mail`, one mail of the daily budget).
- **`checkout`** (`support/simulated-payment.ts`) drives the SIMULATED payment
  provider's checkout page (Pay / Decline / Cancel). It is the only payment
  fake: Stripe and Payrexx are never mocked over HTTP. `@payment` scenarios
  run with `bypassCSP`: the checkout page's CSP (`form-action 'self'`) makes
  Chrome block its redirect back to the website when API and website are
  different origins — a provider bug, see `steps/fixtures.ts`.
- **Mailchimp** has no fake: `@mailchimp` scenarios point the tenant's one
  Mailchimp sync provider at a real test audience (`E2E_MAILCHIMP_*`) and
  restore its list, newsletters and `enabled` afterwards. The API key cannot be
  read back, so the test key stays. Members the scenario adds to the audience
  (often `pending`, with a confirmation mail) stay there; archive them in
  Mailchimp. Scenarios that change the provider share it, so keep them in one
  feature tagged `@mode:serial`.
- **Third parties** (`support/third-party.ts`): analytics, ads, Sentry and
  tracking pixels are blocked in every test; Cloudflare Turnstile is not.
- **Captcha:** the seed creates the Turnstile provider without keys, so the
  `challenge` query fails. Steps that need a captcha call
  `data.ensureChallengeKeys()`, which sets Cloudflare's always-pass test keys
  (`1x00000000000000000000AA`) only when none are configured, and keeps them.
  The API still calls Cloudflare to verify, so it needs outbound internet.

What stays behind on purpose:

- the `mitmachen` subscribe page and the `LOGIN_LINK` system-mail template,
  created once when a freshly seeded stack lacks them;
- invoices (and their payment / subscription period) of e2e readers who
  paid: the API cannot delete subscription periods, which block invoice
  deletion. Find them by mail `e2e+`.

## Visual regression

Proves a tenant renders 1:1 after a migration (Next.js → TanStack Start):
`@visual` screenshots every page in `visual/urls/<app>.json` (committed; the
contract of what gets compared) at the MUI breakpoints 375–1920px and diffs
them against a named baseline set (`E2E_SCREENSHOT_DIR`, gitignored), plus the
homepage with the navigation paper (the burger menu) open. Each page is scrolled
through first so lazy images are loaded, then captured once the DOM has been
quiet for a second and every stylesheet has loaded (an HTML block's embed CSS
arrives after hydration, without a DOM change). Widgets that render differently on every load (a random ad
fill, a random tab, an animated GIF) are listed as CSS selectors under `mask`
in the urls file and painted over in both captures; every other pixel counts.
`waitMs` in the urls file makes every capture wait until the page is that old
(a banner the CMS shows after a delay). Leave the banner 10s or more: tsri's
appears 18s after its query returns, and at `waitMs` 22000 captures under load
still caught it settling, 1px off.
`pinRandom: true` makes `Math.random()` return 0 in both captures, for a page
that picks what it shows at random (and changes its height with it).
`sessionStorage` (key → value) is written before every page load in both
captures, for a tenant whose first page view differs (hauptstadt sends a
first-time visitor from `/` to its `/lesen` landing page; list the landing page
as a page of its own).
`style` is a stylesheet applied during both captures, for a rendering artifact a
mask cannot cover: hauptstadt's fixed banner is 1425px wide and centred at
1536/1920px, so its edge sits on a half pixel and Chromium paints that column
one of two ways at random; the style moves it onto a whole pixel. A paywall
hides the CMS banner (`[data-banner]`) while it is in the viewport, and a
full-page capture races that IntersectionObserver: demo's style hides the banner
on paywalled articles, its `waitMs` lets the 8s banner show everywhere else.

```sh
pnpm tsx e2e/visual/discover.ts tsri --environment production      # record the url list
E2E_SCREENSHOT_DIR=visual/shots/tsri-production pnpm run e2e tsri --environment production --grep @visual --update-snapshots --workers=3
BASE_URL=http://localhost:4299 E2E_SCREENSHOT_DIR=visual/shots/tsri-production pnpm run e2e tsri --grep @visual --workers=3
```

Record a second baseline from a locally built Next server the same way, then
compare the TanStack build against both. Record it on a freshly started Next server, before
`tanstack-route-diff.mjs`: Next renders `/a` on its first request with that
request's query, so the diff's `/a?page=2` left page 2 as every reader's `/a`
(zwoelf). `E2E_VISUAL_MAX_DIFF` (default 0.01)
is the accepted ratio of differing pixels; diff images land in
`e2e/test-results` (`pnpm run e2e:report`). Re-record an existing baseline
with `E2E_VISUAL_MAX_DIFF=0`: `--update-snapshots` only rewrites a shot that
fails the comparison, so under the default ratio a 2px change keeps the old
shot (hauptstadt's Next baseline kept its pre-fix buttons on 200 shots). Pages taller than 15000px are
clipped to their first 15000px (Chromium cannot capture beyond ~16384px).
A `BASE_URL` with only the website selected starts nothing locally.
Screenshots do not cover signing in: `pnpm run e2e hauptstadt --grep password`
(local stack) proves hauptstadt's password login still writes its HttpOnly
session cookie through `/api/cookie` and survives a reload (`auth.feature`).

## Local stack

```sh
pnpm run start:docker                 # postgres, minio, dragonfly
pnpm run e2e bajour
```

With `--environment local` (the default) the run uses its **own stack**, apart
from your dev servers and dev database (`localStack` in `support/targets.ts`):

| Server        | Port                         | Talks to                                     |
| ------------- | ---------------------------- | -------------------------------------------- |
| `api-example` | 4010                         | database `wepublish_e2e`, Dragonfly db 1     |
| tenant        | its serve port + 1000 (5204) | API :4010                                    |
| editor        | 3010                         | API :4010                                    |

Before the tests, `run.ts` runs `prisma migrate deploy` against
`wepublish_e2e` (creating it on the first run) and seeds it whenever
migrations were applied, and starts mailpit (`docker compose`, SMTP :1025 for
the seeded provider, mails at http://localhost:8025). `E2E_DATABASE_URL` picks another database. The
servers are started unless already running on those ports (then reused), and
stopped after the run. Only the selected targets are served, and nothing is
started (nor migrated) for a URL you override (`BASE_URL`, `E2E_EDITOR_URL`,
`E2E_API_URL`). Other Docker services are not started. Cold starts take a while (API
~1–2 min).

- The tenant is a production build (`nx build --skip-nx-cache
  --experimentalBuildMode=compile` into `dist/apps/<tenant>`, overwriting what
  is there), started like the Docker image from `.next/standalone`: `next dev`
  compiles each route on its first request, which outlasts test timeouts. A
  TanStack Start tenant (`vite.config.mts`) is built with `nx build` and runs
  its nitro `.output/server/index.mjs`, again like its image.
- `--dev` (`E2E_DEV=true`) serves it with `next dev` (TanStack: `vite dev`) instead, for hot reload
  while writing tests; the test timeout goes up to 2 min to cover first-request
  compiles. Ignored when `CI` is set. A Next.js app runs one dev server at a
  time, so stop your own `nx serve <tenant>` first, and don't commit the
  `next-env.d.ts` it rewrites.
- Nx runs a task once per checkout: while your own `nx serve editor` (or
  `api-example`) runs **in the same checkout**, the run's server only prints
  "Waiting for editor:serve:development in another nx process" and the run
  fails with `Timed out waiting 180000ms from config.webServer`. Stop yours, or
  serve the e2e editor outside Nx and pass it in:
  `cd apps/editor && API_URL=http://localhost:4010 pnpm exec vite --port 3010`,
  then `E2E_EDITOR_URL=http://localhost:3010 pnpm run e2e …`.
- Reset the e2e data with
  `docker exec wepublish-database-1 psql -U postgres -c "DROP DATABASE wepublish_e2e"`;
  the next run recreates it.

## Review instances

- Create an API token (`wep_…`) in the editor under API tokens
  (`/api-tokens`) and pass it as
  `E2E_API_TOKEN`; in CI it is the `E2E_API_TOKEN` secret. Tokens from the
  "Tokens" page are peering tokens and fail with "Forbidden resource". The
  factories need these scopes: create, get and delete users' subscriptions
  (`CAN_CREATE_SUBSCRIPTION`, `CAN_GET_SUBSCRIPTIONS`,
  `CAN_DELETE_SUBSCRIPTION`), `CAN_CREATE_USER`, `CAN_DELETE_USER`,
  `CAN_GET_INVOICES`, `CAN_GET_PAYMENT_METHODS`, `CAN_GET_SYSTEM_MAILS`,
  `CAN_UPDATE_SYSTEM_MAILS`, `CAN_CREATE_ARTICLE`, `CAN_PUBLISH_ARTICLE`,
  `CAN_DELETE_ARTICLE`, `CAN_CREATE_PAYWALL`, `CAN_DELETE_PAYWALL`,
  `CAN_CREATE_PAGE`, `CAN_PUBLISH_PAGE`,
  `CAN_UPDATE_CHALLENGE_PROVIDER_SETTINGS`. The API-key journeys
  (`api-keys.feature`) also need `CAN_CREATE_USER_ROLE`,
  `CAN_DELETE_USER_ROLE`, `CAN_CREATE_INVOICE`, `CAN_GET_INVOICE` and
  `CAN_GET_AUDIT_LOGS`: they give a test editor a role of their own, have
  them create a key, then take the role's permissions, the account's active
  flag and finally the account away. The key acts for the person who created
  it, so the `E2E_API_TOKEN` key also stops working if its own creator is
  deleted, deactivated or loses `CAN_CREATE_API_TOKEN`.
  The bexio renewal journey also
  needs `CAN_CREATE_INVOICE` (`markInvoiceAsPaid`),
  `CAN_GET_PAYMENT_PROVIDER_SETTINGS`, `CAN_UPDATE_PAYMENT_PROVIDER_SETTINGS`,
  `CAN_GET_LETTER_PROVIDER_SETTINGS`, `CAN_UPDATE_LETTER_PROVIDER_SETTINGS`,
  `CAN_RELOAD_PROVIDERS`, `CAN_GET_SUBSCRIPTION_FLOWS`,
  `CAN_UPDATE_SUBSCRIPTION_FLOW`, `CAN_MANAGE_USER-DELIVERY-MODE` and
  `CAN_GET_MAIL-LOGS` (the address goes through `updateUser`, covered by
  `CAN_CREATE_USER`).
- `@mail` journeys read the mailbox the review's mail provider sends to,
  over IMAP (`support/imap-inbox.ts`): `E2E_IMAP_USER` and
  `E2E_IMAP_PASSWORD` (secrets of the same names in CI), optional
  `E2E_IMAP_HOST` (default `imap.ethereal.email`) and `E2E_IMAP_PORT` (993).
  On review the API sends through an Ethereal SMTP account, which keeps every
  relayed mail, whatever the recipient, in that account's INBOX. Without the
  credentials `@mail` journeys skip.
- The mailbox is shared: a scenario only takes mails received after it
  started (30 s slack) and deletes each mail it read. Ethereal allows 100 MB
  per account and expires mails after hours to days;
  `E2E_IMAP_PURGE_OLDER_THAN_DAYS` deletes older mails once per worker (off by
  default, since others may use the account). `E2E_KEEP_MAILS=true` (workflow input
  `keep_mails`) leaves the mails a scenario read in the mailbox, to look at
  them afterwards (e.g. the bexio pdf attached to a renewal mail).
- `@bexio` journeys check what the bexio provider did in the bexio test
  company through bexio's API (`E2E_BEXIO_API_TOKEN`, the test company's
  token as in the review seed). During its trial bexio only emails its own
  sender address, so the review's bexio provider has a test mailbox (the
  sender, `E2E_BEXIO_TEST_MAILBOX`) that receives every invoice mail to the
  Resend domain; a bexio reader therefore needs a Resend address, and the mail
  check finds its mail by the subject's `(Ref <subscription id>)`.
- `@inbound-mail` journeys read mail that outside servers send, e.g. bexio's
  own invoice mails: Ethereal takes none, so the reader gets an address on the
  Resend receiving domain (`E2E_RESEND_DOMAIN`, `<id>.resend.app`, any local
  part arrives) and `E2E_RESEND_API_KEY` (a full-access key) reads it; both
  are CI secrets. Received mails cannot be deleted, so a scenario only takes
  mails received after it started. **Budget:** the free plan takes 100 mails
  a day, and bexio emails every invoice it creates, the review's nightly
  renewals of seeded Resend readers included: one mail per bexio checkout.
  The review's own mails to a Resend reader still land in Ethereal (`inbox`).
- `@load` is the renewal load test (`renewal-load.feature`, Neue Wege on
  review). It creates synthetic readers by mail and by letter, e.g.
  `E2E_LOAD_READERS=1200/300` (workflow input `load_readers`), all with a
  bexio subscription due for its renewal invoice today. It then starts the
  nightly run with `runPeriodicJobNow` and reads `apiProcessStats` every 10 s.
  Both are refused outside review, development and local. The key needs
  `CAN_RETRY_PERIODIC_JOB`, `CAN_GET_PERIODIC_JOB_LOG`,
  `CAN_GET_MAIL_PROVIDER_SETTINGS` and `CAN_UPDATE_MAIL_PROVIDER_SETTINGS`.
  - **Fails when:**
    - the API pod restarts (new hostname or smaller uptime);
    - rss passes `E2E_LOAD_MAX_RSS_MIB` (default 800; the pod's limit is
      1024 MiB);
    - the run fails;
    - a reader's mail or letter is missing from the mail log, or was
      refused.
  - **Report:** the memory curve goes into the job summary
    (`test-results/load-memory.md`).
  - **Mails are only logged:** Ethereal refuses after about 200 mails
    (`429 Rate limited`), and the run stops on that. So the test switches the
    mail provider to `LOG` for the run. Mails are still composed with
    bexio's pdf, just not sent. It puts the SMTP provider back afterwards, the
    password from `E2E_IMAP_PASSWORD` (Ethereal's SMTP and IMAP logins are
    the same). It refuses a provider it could not put back.
    `bexio-renewal.feature` checks the pdf in a real mail.
  - **Duration:** the 40/10 trial on review01 took about 4.6 s a reader, so
    1500 take close to two hours. The run may take 3 h, the job 4 h. Retries
    are off for the scenario. Try `40/10` first.
  - **Dropped requests:** Cloudflare and the review ingress now and then
    drop one of many requests in a row (`ECONNRESET`, HTTP 502–504 and
    520–524), up to 5 attempts. Creating, reading and deleting readers try again
    (`retryTransient`) without doing a write twice. A retry gets a new
    address, and an existing subscription is taken instead of a second one.
    Readers already created are deleted even when the step fails halfway.
  - **Left behind:**
    - the invoices, in the database and in the bexio test company;
    - the letters, in Pingen staging.

    `E2E_KEEP_LOAD_DATA=true` also keeps the readers.
- `@payment` needs the `simulated` payment method on the plan used (it only
  exists on non-production instances).
- The database is a copy of production — cleanup matters. Search the editor
  for `e2e+` users or `e2e-` slugs if a run was aborted.

In GitHub: Actions → **E2E tests** → `app`, `environment` (+ `review_slot`),
`project` (all / website / editor), optional `grep`, `allow_mutation` (on by default; ignored for production),
`keep_mails`, `load_readers` (with `grep` `@load`) and URL overrides.
