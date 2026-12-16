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
| `JWT_SECRET_KEY` | `ThisIsSuperSecret` | JWT signing key |
| `API_URL` | `http://localhost:4000` | Backend API URL |
| `MEDIA_SERVER_URL` | `http://localhost:4100` | Public media URL |
| `COLLAB_URL` | unset; the editor dev server falls back to `ws://localhost:4300/local` | Public collab websocket URL including the tenant (`wss://<collab host>/<tenant>`). A deployed editor without it does not collaborate |
| `PORT` (collab) | `4300` | Collab listen port. Collab reads `API_URL` as a template: `{tenant}` is replaced by the path's tenant (`http://{tenant}-app-wepublish-api`); without it every tenant uses that URL. Missing or non-http(s) fails boot |
| `MEDIA_SERVER_TOKEN` | `secret` | Media server auth token |
| `S3_ACCESS_KEY` / `S3_SECRET_KEY` | from `.env` | MinIO credentials |
| `GOTENBERG_URL` | `http://localhost:3030` (compose: `http://gotenberg:3000`) | Fallback url of a `gotenberg` pdf renderer without one set in the editor; `GOTENBERG_USERNAME` / `GOTENBERG_PASSWORD` add basic auth |
| `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` | — | Same fallback for a `cloudflare` pdf renderer |
| `REDIS_URL` | `redis://wepublish-local:…@localhost:6379/0` | Dragonfly for shared caches and coordination (`@wepublish/dragonfly/api`, api), the page cache (websites) and the link cache (media); unset = all caching per replica |
| `REDIS_KEY_PREFIX` | `wepublish-local` | Required with `REDIS_URL`; every key must start with it |
| `NEWSLETTER_QUEUE_REDIS_URL` | devcontainer: `redis://local:…@queue-redis:6379/0` | The newsletter SMTP channel's BullMQ Redis (`NewsletterModule.register()`); unset = no queue, no workers, `newsletterSmtpAvailable` false. Read when the app module is imported |
| `NEWSLETTER_QUEUE_PREFIX` | `local` | Required with the queue URL: the medium's key prefix, also the medium in `Feedback-ID` |
| `NEWSLETTER_TRACKING_SECRET` | 64 hex chars | Required with the queue URL (≥ 32 bytes): signs every unsubscribe, web-version, pixel and click token. Rotation adds `NEWSLETTER_TRACKING_SECRET_V2`, … and keeps the old ones |
| `NEWSLETTER_SEND_RATE_PER_HOUR` | `100` | The relay's rate; the mail worker sends one mail every `3600 / rate` s across all replicas |
| `NEWSLETTER_SMTP_ALLOW_PLAINTEXT` | unset | `true` lets the newsletter talk to a relay without TLS (Mailpit, `mailpit:1025`), only while `APP_ENVIRONMENT` is set and not `production` |
