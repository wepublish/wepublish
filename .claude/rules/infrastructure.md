---
paths:
  - "docker/**"
  - "Dockerfile"
  - "docker-compose.yml"
  - ".github/**"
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

### The editor host behind the website (wepublish 6.3.0, wepublish-website 2.2.0)

Every TanStack website serves the editor at `/editor`, and at `/` on a host
that is `EDITOR_URL`'s or starts with `editor.`/`editor-`
(`libs/utils/website/src/tanstack/editor-host.ts`). Three entry points, each
switched on per tenant in `application-configuration`:

- `<website>/editor`: nothing to set, the website Route/Ingress claims `/`.
- `editor-<app>.<tdl>` (`EDITOR_URL`): in `<app>-app` (chart `wepublish`)
  `editor.enabled: false` + `editor.service: <app>-website-wepublish-website-website`
  drop the editor Deployment and point the editor Route/Ingress at the website
  Service (disabled without `service` fails the render).
- `editor.<website host minus www.>`: in `<app>-website` (chart
  `wepublish-website`) `routing.extraHosts: [editor.<host>]` adds a Route (or
  Ingress rule) per host to the website Service, with the main host's
  annotations and TLS (ingress mode: add the host to `routing.ingress.tls`).
  Opt-in, it needs a Cloudflare custom hostname and the customer's CNAME.

**Never move a host between objects or releases.** OpenShift rejects the second
Route for a host (`HostAlreadyClaimed`) and ingress-nginx picks one of two
Ingresses, so the editor host stays on `<app>-app`'s editor Route/Ingress and
only its backend changes. A tenant without a TanStack website (bka, reflekt)
keeps `editor.enabled` and runs `ghcr.io/wepublish/website-example` as
`editor.image`: `production-<app>-<version>` (built by
`on-tag-deploy-production.yml` for a project without `vite.config.mts`, so it
matches its api), `:master` (`on-master-publish-master-artifacts.yml`) only on
staging, with `editor.port: 4000`, `editor.probePath: /api/health` and
website-sized `editor.resources` (the 64Mi default is the nginx editor's); its website pages
are never reachable on the editor host. `apps/editor` and its image go only
after every tenant has switched.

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
`ghcr.io/wepublish/collab:master`, built on master only). It has no database:
it authenticates every connection (and rechecks every 60 s) by calling the
tenant's API GraphQL with the client's token. Its config is `API_URL`, a
template whose `{tenant}` is replaced by the path's tenant (e.g.
`http://{tenant}-app-wepublish-api`, no `/v1`), plus the Sentry vars; missing or
non-http(s) fails boot. There is no tenant list: the segment must match
`^[a-z0-9][a-z0-9-]{0,62}$` (it becomes a hostname), and an API answering 404 or
a host that does not resolve closes the socket with 4404. A new tenant needs no
collab change.

The server listens at `/<tenant>/v1/collab?room=<resource>[:<id>]`. Each app's
`COLLAB_URL` (in the `wepublish` chart's `deployment.env`, reaching the browser
as `collabURL`) is `wss://<collab host>/<tenant>`. Rooms, and the per-user and
per-tenant limits, are keyed by tenant.

**Exactly one pod.** Rooms live in memory, so two pods would split a room
without any error. The chart hard-codes `replicas: 1` with a `Recreate`
strategy (a rolling update would briefly run two); scaling out needs a shared
transport first. A deploy drops every connection, and the clients reconnect.

**Idle timeouts.** The chart's `Ingress` gets ingress-nginx
`proxy-read-timeout`/`proxy-send-timeout` of 3600 s (the default 60 s would cut
quiet sockets), and its OpenShift `Route` gets
`haproxy.router.openshift.io/timeout: 1h` (the router default is 30 s). Values
in `routing.*.annotations` override these. The server's 30 s ping keeps a
socket alive either way.

## Dragonfly (shared cache)

`dragonfly01.wepublish.cloud:6379` (TLS, internal CA `/wepublish/ca.crt`)
serves all media. Terraform in `application-configuration` creates a user
`wepublish-<app>-<env>` per medium and sets `REDIS_URL`, `REDIS_KEY_PREFIX` and
`NODE_EXTRA_CA_CERTS` on api and website pods. The media server reads the same
three variables through `DragonflyModule` + `MediaLinkCacheModule` for its link
cache (`media:links`, `media:rejected-variants` and `media:generations`; misses stay per pod) and caches per pod when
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
