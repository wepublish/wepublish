# Gotchas & Load-Bearing Constraints

Things in this repo that look like tidy-up opportunities but are not. Each entry
records **what breaks**, **why the obvious alternative fails**, and **what pins
it**. Read this before "simplifying" config, barrel files, or lint rules.

This file holds only the cross-cutting entries. Constraints that matter for one
area live in path-scoped rules that load when you touch matching files:
[api](../rules/gotchas-api.md), [websites](../rules/gotchas-website.md),
[editor](../rules/gotchas-editor.md), [media](../rules/gotchas-media.md), [collab](../rules/gotchas-collab.md).

If you hit a subtle failure that cost you real debugging time, add an entry using
the template at the bottom — to the rule file for its area, or here if it is
cross-cutting. A constraint that only lives in one person's head
gets refactored away by the next agent.

---

### ⚠️ Four apps are excluded from the typecheck CI job

`website-typecheck.yml` runs the Nx `typecheck` target of every app that has
one. `api-example`, `media` and `bka` have no such target, and `editor` (whose
target checks its own `tsconfig.app.json`/`tsconfig.server.json`) is passed to
`--exclude`. They do not currently typecheck cleanly against the website setup.
No Nx plugin infers this target here (`@nx/vite` only does it for projects with
a `vite.config.*`), so each website app declares it in its `project.json`. A new
app needs one too, or CI silently skips it.

Two failure modes to avoid:

1. Do not "fix" the exclusion as a side quest — those apps fail for unrelated
   pre-existing reasons.
2. Do not drop an app's `typecheck` target to get CI green. If an app you
   touched stops typechecking, fix the app.

---
### ⚠️ Vitest forces `TZ=UTC`, so local-time bugs pass every test

[vitest.setup-tests.ts](../../vitest.setup-tests.ts) sets `process.env['TZ'] = 'UTC'`
before anything else, and also silences one specific React `act(...)` warning.

A test that passes locally in `Europe/Zurich` but relies on local time will
behave differently under Vitest. Assert on explicit UTC instants, or freeze time
(`vi.setSystemTime` with `vi.useFakeTimers({ toFake: ['Date'] })`) rather than
depending on the ambient zone.

To test a real zone, set `TZ` on the host process (`runInThisContext('process.env')`
from `vm`) in `beforeAll` and restore it in `afterAll`, as
[periodic-job.timezone.spec.ts](../../libs/membership/api/src/lib/periodic-job/periodic-job.timezone.spec.ts)
does. That spec pins the periodic job's `@db.Date` handling: a local midnight
written to a `date` column lands on the previous day outside UTC (verified
2026-10-06 in CEST: catch-up runs died on the unique `date`, retries found no
row). `toDbDate`/`fromDbDate` in `periodic-job.service.ts` convert at the
database boundary.

---
### ⚠️ Prisma 7 drops empty filters inside an `AND`/`OR` list

Prisma 7.10 compiles a top-level `OR: []` to "nobody", but silently drops every
empty entry (`{}`, `{ OR: [] }`, `{ AND: [] }`) of an `AND`/`OR` list:
`{ AND: [base, { OR: [] }] }` is just `base`, and `{ OR: [{}, x] }` is just `x`.
Field filters such as `in: []` are never dropped. The mail-send "Platzhalter"
segment put `{ OR: patterns.map(…) }` without patterns into an `AND` and counted
(and would have mailed) the whole audience (TSRI, 2026-11).
[where-matcher.ts](../../libs/membership/api/src/lib/mail-send/where-matcher.ts)
now throws on an empty `AND`/`OR` and on `{}` inside an `OR`. Never build an
`OR` from a list that can be empty: say "nobody" as `{ id: { in: [] } }`
(`NOBODY` in `mail-send-recipient.service.ts`, `NO_SUBSCRIPTION` in
`subscription-flow.resolver.ts`), and keep `{}` out of `OR` lists — say
"everybody" as `{ id: { notIn: [] } }`, which compiles to `1=1` there too.

---
### ⚠️ CI runs one Vitest worker per project — `maxWorkers: 1` is load-bearing

The `ci` configuration in [nx.json](../../nx.json) sets `maxWorkers: 1`.
`test-backend` runs 10 Nx tasks at once on a 4-vCPU GitHub runner, and without
the cap every task started its own pool of ~3 workers. With ~30 processes on 4
cores and coverage on, a test was ~30× slower than locally, and MUI specs around
0.7 s hit the 15 s `testTimeout` (`ui-editor`, 2026-10-16). Don't raise
`testTimeout` or drop the cap to "speed CI up". Make a slow spec cheaper instead.
Each uncached run (all 92 tasks) took ~11 min with the cap and 9 m 04 s
without it, but the run without it failed. Two workers were tried and gave
nothing: 11 m 24 s, and `membership-editor` timed out again (2026-10-16, one
run each).
In happy-dom the cost is mostly `getComputedStyle`, which MUI's Popper and
`TextareaAutosize` call on every open or render.

Local runs don't use `-c ci`. When reproducing CI locally with `-c ci`, add
`--maxWorkers=4` to get your cores back.

---
### ⚠️ A spec must listen on `127.0.0.1` before `supertest` touches the server

On a server that is not listening, supertest calls `listen(0)` per request,
which binds the IPv6 wildcard `[::]`. macOS hands that bind a port another
process already holds on `127.0.0.1` (VS Code's extension host keeps ~160 such
listeners; libuv sets `SO_REUSEADDR` and the kernel only checks same-address
binds). The request then goes to that process, which never answers, and a
random test hits the 15 s `testTimeout` — `membership-api`, about 1 request in
30, reproduced with plain express + supertest, no Nest and no load
(2026-10-26). A bind to `127.0.0.1` cannot collide, but a `listen` with a host
is asynchronous, so the spec has to do it before the first request:
`await app.listen(0, '127.0.0.1')` instead of `app.init()`, closed in the
matching `after*` hook. `vitest.setup-nest.ts` makes supertest throw on a server
that is not listening, so the old form cannot creep back.

---
### ⚠️ nx loads `.env` into every task, tests included

`.env` sets `REDIS_URL` and nx passes it into tests (verified 2026-10-01), so
`vitest.setup-tests.ts` and `vitest.setup-nest.ts` delete it (along with
`REDIS_KEY_PREFIX`). Pinned by `dragonfly.module.spec.ts`. The built api
loads `.env` too (`ConfigModule.forRoot()`), so to run it without Dragonfly set
`REDIS_URL=` (empty) instead of unsetting it.

---
### ⚠️ Startup writes must be race-free: replicas boot at the same time

Several API pods start together (every deploy, a new medium with 2+ pods). A
check-then-write at boot (`findUnique` then `create`) and even Prisma's
`upsert` (it is a read plus an insert unless Prisma can turn it into a native
`ON CONFLICT`) let all but one pod die with P2002 on a fresh database (verified
2026-10-06: `settings.analyticsProvider`, then `settings_name_key`).
`GoogleAnalyticsDbConfig.initDatabaseConfiguration` and
`reconcileProviderRegistry` therefore insert with
`createMany({ skipDuplicates: true })` (`INSERT … ON CONFLICT DO NOTHING`).

Pinned by `google-analytics-db-config.spec.ts` and the "several replicas" cases
in `reconcile-provider-registry.spec.ts`, whose fakes race like Prisma does.
### ⚠️ `prisma migrate dev` refuses to run against a database other branches migrated

The local Postgres is shared by every worktree. Once a migration from another
branch has been applied to it, `prisma migrate dev` in a worktree that lacks
that folder reports it as missing and wants to reset the database, which drops
every table (`migrate status` still says "up to date", it does not flag extra
migrations).

Write the migration by hand instead: `npx prisma migrate diff
--from-config-datasource --to-schema libs/api/prisma/schema.prisma --script`
prints the SQL (strip the parts that belong to the other branches), put it in a
`YYYYMMDDHHMMSS_name/migration.sql` folder, then `npx prisma migrate deploy`
applies only the pending folders and does not care about extra ones
(verified 2026-10-15 with `20261015100000_letter_layout`).

Nothing guards this — a reset here is silent until the data is gone.

---
### ⚠️ Apollo mocks: incomplete data and Apollo 3 matchers

A mocked result that lacks a fragment field (`Missing field 'goodie' while
writing result` in stderr) leaves the normalised object incomplete, and Apollo
refetches with a mock that is already used up. Type mocks with
`satisfies Exact<…Fragment>` (never `as`) or build them with the
`@wepublish/mocks/website` factories, and write "no value" as `null`, not
`undefined`. Treat any `Missing field` line in a spec's stderr as a bug.

The top-level `variableMatcher` of Apollo 3 is silently ignored in Apollo 4:
match any variables with `request: { query, variables: () => true }`
(`anyVariables` in the mocks lib).

---
### ⚠️ `prisma migrate deploy` targets `DIRECT_DATABASE_URL` from `.env`, not the `DATABASE_URL` you pass

[prisma.config.ts](../../prisma.config.ts) loads `.env` and takes
`process.env['DIRECT_DATABASE_URL'] || process.env['DATABASE_URL']` as the
datasource («DIRECT_DATABASE_URL bypasses PgBouncer»). So
`DATABASE_URL=postgresql://…/throwaway pnpm prisma migrate deploy` still
migrates whatever `.env`'s `DIRECT_DATABASE_URL` points at.

Verified 2026-11-08 in a worktree: the command printed «All migrations have
been successfully applied» while the throwaway database stayed empty, and 12
migrations (11 from master plus the branch's own) had landed in the shared
`wepublish` database of another checkout's Docker stack. The API booted
against the throwaway database then died with `relation
"public.settings.analyticsProvider" does not exist`.

Override **both** variables for any Prisma CLI call that must hit another
database: `DATABASE_URL=… DIRECT_DATABASE_URL=… pnpm prisma migrate deploy`.
The running API reads only `DATABASE_URL`
(`libs/nest-modules/src/lib/database/prisma.service.ts`), which is why the
boot and the migration disagreed.

**Load-bearing:** the `DIRECT_DATABASE_URL` preference in `prisma.config.ts`
is what production relies on for advisory locks through PgBouncer; do not
"fix" it by dropping the fallback order.

Nothing guards this — a regression here is silent: the CLI reports success
against the wrong database.

### ⚠️ The editor locale files are not safe to rewrite with `JSON.parse`/`stringify`

`apps/editor/src/app/locales/{de,en,fr}.json` contain duplicate keys (e.g.
`settingList.sessionTtlDays` twice in `de.json`) and `«`-style escapes.
Loading and re-serialising a file silently drops the first duplicate and
rewrites the escapes — verified on 2026-09-30, the round-trip changed 14 lines in
`de.json` that had nothing to do with the edit.

Insert new keys textually at a known anchor line instead, then check the result
still parses. `libs/website/translations` round-trips cleanly.

Nothing guards this — a regression here is silent.

---

### ⚠️ `membership-api` cannot import `@wepublish/session/api`

`libs/membership/api` compiles with `noImplicitReturns` and
`noPropertyAccessFromIndexSignature`; `libs/session/api` does not. Because path
aliases point at source, importing `JwtService` pulls `session.service.ts` and
`totp.service.ts` into membership's typecheck and fails `tsc` and ts-jest with
TS7030/TS4111 errors in files you did not touch.

Inject `AUDIENCE_JWT_SERVICE` from `@wepublish/authentication/api` instead;
`SessionModule` binds it to `JwtService` the same way it binds
`SCOPED_JWT_VERIFIER`.

Pinned by `libs/session/api/src/lib/session.module.spec.ts`.

---

## Adding an entry

Keep the house style: a future agent must be able to tell _why_ the obvious
change is wrong without re-running your debugging session.

```markdown
### ⚠️ <one-line claim, in present tense>

<What the code does now, with a link to the file. Quote an existing inline
comment if there is one.>

<What actually failed, with concrete evidence — the error string, the row count,
the measured number. "It broke" is not evidence.>

<Why the obvious alternative cannot work. This is the part that stops the next
refactor.>

**Load-bearing:** <which specific lines must not be removed, and what happens
if they are.>

Pinned by `<path/to/the.spec.ts>` ← if a test guards it. If nothing guards it,
say so explicitly: "Nothing guards this — a regression here is silent."
```

Rules of thumb:

- **Date a fact you verified against live behaviour** ("verified against a real
  Mailgun response on 2026-08-25"), so a reader knows how stale it may be.
- **Prefer numbers to adjectives.** "Died at ~5 000 rows" beats "died partway".
- **Delete an entry when the constraint is genuinely gone.** A stale gotcha is
  worse than none — it makes readers distrust the whole file.

### ⚠️ A registry provider is never falsy: ask `isProviderLoaded`, not `!provider`

`registry.mailProvider`, `letterProvider`, `pdfRenderer` and `challengeProvider`
are swappable proxies ([`swappable-provider.ts`](../../libs/provider-registry/api/src/lib/swappable-provider.ts)).
With no integration set up they stay truthy and throw
`ProviderNotConfiguredError` on any property read, so `if (!provider)` never
fires. Guard with `isProviderLoaded(provider)` (`@wepublish/utils/api`), which
uses `in` and does not throw. A nightly step that hits the error anyway is
recorded as `skipped`, not failed (`PeriodicJobExecutor.runStep`).
