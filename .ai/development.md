# We.Publish Development Guide

## Local Setup

```bash
pnpm install                 # Install dependencies
pnpm run start:docker         # Start PostgreSQL + MinIO (S3) + Dragonfly
pnpm run migrate              # Run Prisma migrations + seed
pnpm run watch                # Start all services (API, editor, media, collab, website)
```

## Local Service URLs

| Service | URL | Description |
|---------|-----|-------------|
| API | http://localhost:4000 | GraphQL API (NestJS) — the `api-example` app |
| Editor | http://localhost:3000 | Admin CMS UI — Vite dev server, client-rendered |
| Website | http://localhost:4200 | Example website frontend |
| Media | http://localhost:4100 | Media/image server |
| Collab | ws://localhost:4300/local | Collaborative form websocket server (`GET /health` over http) |
| PGAdmin | http://localhost:8000 | Database admin UI |
| MinIO | http://localhost:9001 | S3 storage console |
| Dragonfly | redis://localhost:6379 | Shared caches (`@wepublish/kv-ttl-cache/api`) and coordination (`@wepublish/dragonfly/api`); admin `default`/`dragonfly` |

`docker-compose.yml` also defines `mailpit` for catching outbound mail locally,
and a `migration` service used by the full-stack `pnpm run try` path.

This table is the canonical one. For *when* to start these services and in what
order, see [dev-environment.md](../.claude/docs/dev-environment.md).

## Docker (Full Stack)

```bash
pnpm run try                  # Start full stack via docker-compose (database, api, editor, media, storage)
```

## Environment Variables

Key variables for local development (set via `.env` or docker-compose):

| Variable | Default | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | `postgresql://postgres@localhost:5432/wepublish?schema=public` | PostgreSQL connection |
| `DATABASE_STATEMENT_TIMEOUT_MS` | off | Postgres cancels any single API statement after this many ms; only for direct connections, never behind PgBouncer (see gotchas-api) |
| `JWT_SECRET_KEY` | `ThisIsSuperSecret` | JWT signing key |
| `API_URL` | `http://localhost:4000` | Backend API URL |
| `MEDIA_SERVER_URL` | `http://localhost:4100/wepublish` | Public media URL, ending in the tenant (`MEDIA_SERVER_INTERNAL_URL` too) |
| `MEDIA_TENANTS` (media) | one tenant `wepublish` on MinIO | JSON map of tenant to `{accessKey, secretKey, uploadBucket, transformationBucket, publicHost, fallbackUrl?}`; `S3_ENDPOINT`/`S3_PORT`/`S3_SSL`/`S3_REGION` are shared. Media reads `API_URL` as a `{tenant}` template like collab |
| `COLLAB_URL` | unset; the editor dev server falls back to `ws://localhost:4300/local` | Public collab websocket base URL (`wss://<collab host>`). The editor server appends the lowercased `APP_NAME` as tenant; a URL already ending in it is kept. Without it, or without a slug `APP_NAME`, a deployed editor does not collaborate |
| `PORT` (collab) | `4300` | Collab listen port. Collab reads `API_URL` as a template: `{tenant}` is replaced by the path's tenant (`http://{tenant}-app-wepublish-api`); without it every tenant uses that URL. Missing or non-http(s) fails boot |
| `S3_ACCESS_KEY` / `S3_SECRET_KEY` | from `.env` | MinIO credentials |
| `GOTENBERG_URL` | `http://localhost:3030` (compose: `http://gotenberg:3000`) | Fallback url of a `gotenberg` pdf renderer without one set in the editor; `GOTENBERG_USERNAME` / `GOTENBERG_PASSWORD` add basic auth |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` | — | Same fallback for a `cloudflare` pdf renderer |
| `REDIS_URL` | `redis://wepublish-local:…@localhost:6379/0` | Dragonfly for shared caches and coordination (`@wepublish/dragonfly/api`, api), the page cache (websites) and the link cache (media); unset = all caching per replica |
| `REDIS_KEY_PREFIX` | `wepublish-local` | Required with `REDIS_URL`; every key must start with it |
