---
paths:
  - "docker/**"
  - "Dockerfile"
  - "docker-compose.yml"
  - ".github/**"
  - "tools/ci/**"
  - "apps/*/package.json"
  - "pnpm-workspace.yaml"
  - "helm/**"
  - "deployment/**"
---

# Infrastructure

## Cloud & Hosting

- **OpenShift** (self-hosted Kubernetes)
- **Helm** charts for deployment configuration (`helm/charts/`)
- **Flux** for GitOps-based deployments — not Argo CD. Flux's helm-controller
  reconciles a `HelmRelease` (`helm.toolkit.fluxcd.io/v2`) per app, and Flux's
  image-automation (`image.toolkit.fluxcd.io/v1` `ImagePolicy`, via the
  `$imagepolicy` markers) bumps image tags. Both halves are Flux.

## CI/CD

- **GitHub Actions** for all build, test, and deployment pipelines
- Review environments deployed per PR
- Docker images pushed to GitHub Container Registry (GHCR)
- **Affected scoping** on PRs goes through `tools/ci/nx-scoped.sh` (modes and
  fallbacks in [verification.md](../docs/verification.md)). It sorts and compares
  with `LC_ALL=C`: uutils `comm` (Ubuntu 25.10+) compares bytes while `sort`
  follows the locale. A spec that reads a file outside its project and that
  project's dependencies must put the file into the target's hash, or Nx Cloud
  replays a cached pass (`mcp-api` uses a `runtime` input for the schema).
- **Auto review** (`auto-review.yml`): Claude reviews a PR to `master` from a
  branch in this repo once someone turns on auto-merge, and again on each push
  while it stays on; earlier pushes cost no tokens. It keeps one comment up to
  date, with a fix for each problem, and approves only if
  [tools/ci/low-risk.js](../../tools/ci/low-risk.js) finds no sensitive path or
  code **and** Claude calls the change low risk (looks, wording, translations,
  or tests that lose no check) and fine. GitHub's auto-merge then merges. What
  the script stops gets `/code-review` on Opus, bugs and security in one run,
  with a "Look here first" list for the reviewer, and a lookup of the packages
  the PR adds in GitHub's vulnerability database. The rest gets a short review
  on Sonnet. [REVIEW.md](../../REVIEW.md) holds the review and security rules;
  the job, `/code-review` and Claude Ship's Code Review all read `master`'s copy
  only. Ship runs outside this repo, when someone comments `@claude review`; the
  job waits for a Ship review that is running and counts it in the grade, but
  does not need one. `claude.yml` ignores Ship's own comment commands on pull
  requests. The
  `code_review` step has `Bash` to read the change with `git show`, so keep its
  `--permission-mode default` and `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`: the
  action's own default lets Claude run other commands. That variable makes every
  command need a sandbox, so the job installs `bubblewrap` and `socat` first. A
  review that did not see the change reports `reviewed: false` and gets no grade.
  The grade (A+ to F) is computed from the worst problem's severity,
  security included, and does not decide the approval. Approving needs the repo
  variable `AUTO_APPROVE=true`. A run that does not approve dismisses the job's
  earlier approvals, but only once it ends: keep the variable off unless branch
  protection dismisses stale approvals, or an approval outlives the next push
  until then. It runs on
  `pull_request_target` from `master`'s copy: never check out or run the PR's
  code there, and never give the `review` job write access. Specs:
  `pnpm nx test ci-scripts`.

## Containerization

- **Docker** for local development (`docker-compose.yml`)
- Multi-stage Dockerfile for all production builds (API, editor, website, media, collab, migration)
- **MinIO** as S3-compatible object storage for media in local dev

### Runtime dependencies of api, media, collab and editor

pnpm workspace. `apps/api-example`, `apps/media`, `apps/collab`, `apps/editor` and
`docker/migration` are the only workspace packages besides the root.
`docker/migration` holds the runtime dependencies of the migration image
(`prisma migrate deploy`, seed, changelog sync), and the image ships its
`pnpm deploy --prod` output; the Dockerfile has no `npm install`/`npx` left
(`sentry-cli` is the pinned root devDependency `@sentry/cli`). Each app
`package.json` lists exactly the
packages its webpack bundle `require()`s at runtime, as `"catalog:"` entries
whose versions live in the `catalog:` of `pnpm-workspace.yaml` (the root
`package.json` points at the same entries). The image ships the bundle plus
`pnpm --filter <app> deploy --prod` output and runs it with plain `node` — no
pkg binary. **Adding a runtime import to code these apps reach means adding the
package to the catalog and to that app's `package.json`**; otherwise the
image boots with `Cannot find module`. Each image build fails fast on that:
`docker/check-runtime-deps.js` runs right after `nx build` and rejects both
missing and unused entries — a listed peer of a loaded package counts as used,
which is how lazily loaded optional peers pass (run it locally the same way:
`node docker/check-runtime-deps.js dist/apps/<app> apps/<app>/package.json`;
its specs run with `pnpm nx test docker-scripts`; `docker/app-images.spec.js` fails when a workspace app has no base-image manifest `COPY` or no check-runtime-deps line, or when collab is built anywhere but master). It only counts double-quoted
`require("…")` / `import("…")`, which is how webpack and vite emit externals;
single-quoted ones are third-party code inlined into the bundle, like
node-fetch's optional `require('encoding')`. The API's Prisma client is generated inside the deploy
directory (`prisma generate` resolves `@prisma/client` from the schema's
location), and pnpm 12.9's unreferenced `.pnpm/@` / `.pnpm/@<scope>` copies are
deleted after each deploy.

## Collab server (`apps/collab`)

The websocket server for collaborative form editing, **one per environment,
shared by all tenants** (chart `helm/charts/wepublish-collab`, image
`ghcr.io/wepublish/collab:master`, built on master only). It has no database
and never sees a session token: the editor asks its API for a two-minute ticket
(`createCollabTicket(room)`, an EdDSA JWT with `aud: collab`, the room, the
user's name and `tenant`, the API's lowercased `APP_NAME`; without a valid
`APP_NAME` the API signs none) and collab checks it against the tenant's `/.well-known/jwks.json`
(cached 10 min). Its config is `API_URL`, a
template whose `{tenant}` is replaced by the path's tenant (e.g.
`http://{tenant}-app-wepublish-api`, no `/v1`), plus the Sentry vars; missing or
non-http(s) fails boot. There is no tenant list: the segment must match
`^[a-z0-9][a-z0-9-]{0,62}$` (it becomes a hostname), and an API answering 404 or
a host that does not resolve closes the socket with 4404. A new tenant needs no
collab change.

The server listens at `/<tenant>/v1/collab?room=<resource>[:<id>]`. Each app's
`COLLAB_URL` (in the `wepublish` chart's `deployment.env`) is the base
`wss://<collab host>`; the editor appends `APP_NAME` (= `${app_name}`, the
folder name in `application-configuration`) and hands the browser
`wss://<collab host>/<tenant>` as `collabURL`. A value that already ends in the
tenant still works, so the Terraform template needs one value per environment.
Rooms, and the per-user and per-tenant limits, are keyed by tenant.
`?room=online` (ticket needs only `CanLoginEditor`) is the sidebar's presence
socket, one per editor tab; see [gotchas-collab.md](gotchas-collab.md).

**Exactly one pod.** Rooms (who is connected) live in memory, so two pods would split a room
without any error. The chart hard-codes `replicas: 1` with a `Recreate`
strategy (a rolling update would briefly run two); scaling out needs a shared
transport first. A deploy drops every connection, and the clients reconnect.
The pod runs with a read-only root filesystem and no service account token:
collab must not write to disk.

**Idle timeouts.** The chart's `Ingress` gets ingress-nginx
`proxy-read-timeout`/`proxy-send-timeout` of 3600 s (the default 60 s would cut
quiet sockets), and its OpenShift `Route` gets
`haproxy.router.openshift.io/timeout: 1h` (the router default is 30 s). Values
in `routing.*.annotations` override these. The server's 30 s ping keeps a
socket alive either way.

## Media server (`apps/media`)

**One per environment, shared by all tenants** (chart `helm/charts/wepublish-media`,
image `ghcr.io/wepublish/media:master`); the `wepublish` chart's own media pod goes
with `media.enabled: false`. Every route is under `/<tenant>/` (`/<tenant>?imageId=`,
`/<tenant>/<imageId>`, `/<tenant>/document/<id>` …; the controller's `version: '1'` is
dead, versioning is off), so each API's `MEDIA_SERVER_URL` and
`MEDIA_SERVER_INTERNAL_URL` end in its tenant, and the API's health check hits
`/<tenant>/health`, which is 404 for an unconfigured tenant; the pod probes use `/health`.
`MEDIA_TENANTS` (a secret, JSON) is the tenant list: each tenant's R2 key pair,
two buckets and public host. An unknown tenant is 404. `API_URL` is a `{tenant}`
template as for collab; uploads, deletes and transformation signatures are checked
against that tenant's JWKS (no issuer check: the API signs with its public
`HOST_URL`). A new tenant needs a `MEDIA_TENANTS` entry. Moving a tenant changes
its media URLs: old `media-<tenant>` links break. Missing media redirects to the
tenant's `fallbackUrl`, else `MEDIA_FALLBACK_URL`: another tenant's media base
(`https://media.wepublish.cloud/<tenant>`), the request's own tenant segment is
dropped. Review slots run their own media pod (PR code, `MEDIA_FALLBACK_URL` baked
in per PR) with a one-tenant `MEDIA_TENANTS`.

## Dragonfly (shared cache)

`dragonfly01.wepublish.cloud:6379` (TLS, internal CA `/wepublish/ca.crt`)
serves all media. Terraform in `application-configuration` creates a user
`wepublish-<app>-<env>` per medium and sets `REDIS_URL`, `REDIS_KEY_PREFIX` and
`NODE_EXTRA_CA_CERTS` on api and website pods. The shared media server needs a Dragonfly user of its own
and reads the same three variables through `DragonflyModule` + `MediaLinkCacheModule` for its link
cache (keys carry the tenant) (`media:links`, `media:rejected-variants` and `media:generations`; misses stay per pod) and caches per pod when
they're unset; media are separated by key
prefix ([gotchas-api.md](gotchas-api.md)), mirrored locally by `docker/dragonfly/users.acl`.
In production the api refuses `redis://` and verifies Dragonfly against the CA.
It holds page data, articles/pages/authors/images and anonymous GraphQL
answers — never sessions or integration settings. Production runs it without
`--cache_mode` and backs it up, so nothing is evicted and the locks and
counters below survive; full, it rejects writes, cache resets included, so give
it headroom (`used_memory` well below `maxmemory`). The local
`docker-compose.yml` still starts it with `--cache_mode=true`.
With Dragonfly configured but unreachable the nightly job does not run (without
`REDIS_URL` the database keeps it to one replica), and the UptimeRobot check
(`/health`, `monitoring.tf`) turns red; pod probes ignore it. The night
(`PeriodicJobExecutor.runNight`) runs, each step failing on its own: periodic
jobs → Mailchimp sync (contacts out; audience status and campaign clicks back
in as email quality evidence) → mail log sync (poll fallback for missed
webhooks; notes `lastPollAt`/`lastPollError` on the mail provider row) →
email quality recompute (`EmailQualityService.recomputeAll`, the only thing
that turns an address `unresponsive` by time passing; settings
`emailQualityUnresponsiveAfterDays` / `emailQualityMinMailsForUnresponsive`).
`runPeriodicJobNow` reruns today's periodic job on demand, under the same run
lock. It is refused outside review, development and local (`isLoadTestAllowed`)
and exists for the e2e `@load` test, which reads `apiProcessStats` meanwhile.
Cross-replica locks (`lock:*`: jobs, the running periodic job, migrator ticks,
tracking pixels, used TOTP codes) and counters (`count:*`: TOTP failures) live there as well.
Websites share their rendered ISR pages there too (Next `cacheHandler`, nothing
written to disk; [utils-website README](../../libs/utils/website/README.md)):
publishing rebuilds front page and pages through `website:pages`, but an
article page only when that article or the layout changed. 404s are never
cached, not even by Cloudflare.

## Migration flow

The migration container (and `pnpm run migrate` locally) runs three steps in order:

1. `prisma migrate deploy` — applies `libs/api/prisma/migrations/`
2. seed (`run-seed.js` / `prisma db seed`)
3. **user-facing changelog sync** (`pnpm run changelog:sync`) — copies every entry
   from `libs/api/changelogs/` into the instance's `changelog.entries` table (see
   `libs/api/changelogs/README.md`; sync code lives in
   `libs/changelog/api/src/lib/sync/`). Every PR that changes something an editor
   user can notice should add a changelog entry folder there — scaffold it with
   `pnpm run changelog:create "Title" [--action-required]`, or let Claude Code
   draft it (en/de/fr) from the branch diff with `pnpm run changelog:generate`
   (uses the developer's local Claude Code login, no API key). Entries support
   translations via `changelog.<locale>.md` files (de/en/fr).
   The sync source files are compiled standalone in the Dockerfile seed stage
   (`docker/tsconfig.yaml_seed`), so they may only import node builtins and the
   packages in `docker/migration/package.json`.

## Infrastructure as Code

- **Terraform** for infrastructure management
- This repo only *builds* images and *publishes* the Helm charts (charts go to a
  GitLab ChartMuseum on push to `master`, when `helm/charts/**/Chart.yaml`
  changes). Nothing here applies anything to a cluster. The `HelmRelease`
  objects that actually deploy the charts are generated by Terraform in the
  separate `application-configuration` repo
  (`terraform/modules/wepublish_app/templates/`), so a chart version bump has to
  land on `master` here *before* the pinned `version:` is raised there.
