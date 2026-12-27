# Running the Dev Environment

Command reference and env vars live in
[.ai/development.md](../../.ai/development.md). **This file is about agent
discipline** — which processes are long-running, what order they start in, and
what must never happen during setup.

## The one rule that matters

**A long-running process never belongs in a setup or verification step.**

`pnpm run dev`, `pnpm run watch`, `pnpm run serve`, `nx serve <app>`, and
`pnpm run try` do not terminate. Start them only when the user explicitly asks to
run the app — and then start them in the **background**, report the URLs, and
hand back. Never start one to "check whether the change works" when a test or a
typecheck answers the question, and never leave a foreground server blocking the
session.

If you genuinely need the running app to verify something visual, say so, start
it in the background, and tell the user what you are looking for.

## Startup order

`pnpm run dev` = `start:docker` then `watch`, and `watch` = `migrate` then serve.
So the dependency chain is:

```
docker (database + storage + dragonfly)  →  prisma migrate + seed  →  services
```

Skipping a step fails in a way that looks like an application bug:

- **No Docker** → Prisma cannot reach Postgres; `migrate` fails on connect.
  Without Dragonfly the API still works and caches in memory, but logs
  "Dragonfly unavailable", namespace resets stay local to the replica and the
  nightly job does not run while `REDIS_URL` points at it; with `REDIS_URL=`
  (empty) the database keeps the nightly job to one replica as before
  Dragonfly. The compose `api` (production image, would need `rediss://`) runs
  without it.
- **No migrate** → the API boots against a schema that does not match the client,
  and resolvers fail at query time rather than at boot.

```bash
pnpm run dev            # everything: docker → migrate → api, editor, media, collab, website-example
pnpm run start:docker   # just Postgres + MinIO + Dragonfly
pnpm run migrate        # prisma migrate deploy + seed
```

To run one service, still bring up Docker and migrate first, then
`pnpm run watch:api-example` / `watch:editor` / `watch:media` /
`watch:collab` / `watch:website-example`. Collab needs the API running (it
reads the API's signing keys) but no database of its own; without it the editor's
forms still work, they just don't collaborate.

## Which URL is which

Ports and what each service is: the **Local Service URLs** table in
[.ai/development.md](../../.ai/development.md). Do not restate it here — one
table, one place.

## Handling common requests

- **"Start everything"** → `pnpm run dev`, backgrounded. Report the service URLs
  once the services are up.
- **"Start just the API"** → `pnpm run start:docker`, then `pnpm run migrate`, then
  `pnpm run watch:api-example`.
- **"Reset my database"** → **destructive, and there is no script for it.** The
  volumes are `wepublish_database` (Postgres) and `wepublish_storage` (MinIO):

  ```bash
  docker compose down
  docker volume rm wepublish_database    # or wepublish_storage for media
  pnpm run start:docker && pnpm run migrate
  ```

  `pnpm run clean:media` removes `wepublish_storage` for you. There is no
  equivalent for the database — drop `wepublish_database` explicitly as above.

  `docker volume rm` refuses while a container still references the volume, so
  run `docker compose down` first. Confirm with the user *before* dropping
  anything and say exactly what is lost.
- **"Why is my GraphQL type missing?"** → almost always a stale
  `schema-v2.graphql`. Start the API to regenerate it, then `pnpm run generate-api`.
  See [graphql-prisma.md](graphql-prisma.md).
- **"Is my setup healthy?"** → `docker ps` (database + storage + dragonfly up?), then check the
  service ports. Do not start services to answer this.

## Guardrails

- **Never commit a `.env` file**, and never print secrets from one into the
  transcript. `docker-compose.yml` carries local-only dev credentials; real
  secrets come from the deployment environment.
- **Confirm before dropping a volume or resetting the database.** Losing local
  seed data is cheap; losing a developer's hand-made test fixtures is not.
- **Do not run Prettier manually** — the Husky `pre-commit` hook runs
  `pretty-quick --staged`. See [verification.md](verification.md).
- **Do not run `pnpm update` or `pnpm add` to "fix" a failing build** without
  saying why. It rewrites `pnpm-lock.yaml` and produces a large unrelated diff.
  A `Cannot find module` after a pull usually means a package is imported but
  not declared: pnpm only exposes declared dependencies, so add it to the root
  `package.json` at the version already in the lockfile.
