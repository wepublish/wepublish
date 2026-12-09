# We.Publish Architecture

## Overview

We.Publish is a headless CMS platform for publishers, built as an Nx monorepo. It consists of a GraphQL API backend, an admin editor UI, a media server, and multiple website frontends for different publishers.

## Directory Structure

```
/
├── apps/               # Deployable applications
│   ├── api-example/    # NestJS GraphQL API server (main backend)
│   ├── editor/         # React CMS admin panel (Vite SPA, React Router)
│   ├── media/          # NestJS media server (image transform + S3)
│   ├── website-example/# Reference website frontend (TanStack Start)
│   └── <publisher>/    # Publisher-specific websites (bajour, tsri, mannschaft, etc.)
├── libs/               # Reusable libraries (~50 modules)
│   ├── api/            # Core API library (Prisma schema, shared models)
│   ├── ui/             # Shared MUI component library
│   ├── nest-modules/   # NestJS utilities (PrismaModule, URLAdapter)
│   └── <domain>/       # Domain modules (article, payment, membership, etc.)
├── deployment/         # Deployment scripts
├── helm/               # Kubernetes Helm charts
└── docker/             # Docker build utilities
```

## Applications

| App | Tech | Port | Purpose |
|-----|------|------|---------|
| `api-example` | NestJS (node:http adapter) + Apollo Server | 4000 | GraphQL API backend |
| `editor` | Vite + React + React Router (client-rendered; Express host) | 3000 | Admin CMS interface |
| `media` | NestJS (node:http adapter) | 4100 | Image upload, transformation, S3 storage |
| `website-example` | TanStack Start (Vite + nitro) | 4200 | Reference website frontend |

**The editor is client-rendered — there is no SSR.** `nx build editor` produces
two bundles: `browser` (the Vite client bundle) and `server`. The server is a
small Express host ([apps/editor/server.ts](apps/editor/server.ts), whose app is
built in [src/server-app.ts](apps/editor/src/server-app.ts)) that serves the
static browser bundle and, in `src/main.server.ts`, splices a
`<script type="application/json">` settings blob into `index.html` before
`</head>` — that is how runtime env (`API_URL`, `SENTRY_DSN`, `APP_NAME`) reaches
the client. It does not render React. Do not mistake `server.ts` for SSR, and do
not add `renderToString` there expecting the app to hydrate.

## Library Organization

Libraries follow a domain-driven structure. Each domain module typically has sub-packages:

```
libs/<domain>/
├── api/        # Backend: NestJS module, service, resolver, GraphQL models
├── editor/     # Editor-specific components and hooks
└── website/    # Website-specific components and hooks
```

### Core Libraries

| Library | Purpose |
|---------|---------|
| `api` | Prisma schema, shared database types, core models |
| `nest-modules` | PrismaModule, URLAdapter, shared NestJS providers |
| `authentication/api` | JWT auth, `@Public()`, `@CurrentUser()` decorators |
| `permissions/api` | RBAC: `@Permissions(CanCreateArticle)`, permission guards |
| `ui` | Shared MUI component library (buttons, alerts, modals, typography) |
| `utils/api` | Sorting, filtering, pagination helpers, `@PrimeDataLoader()` |
| `block-content` | Rich text blocks and content rendering (Slate-based) |

### Content Domain Libraries

`article`, `page`, `image`, `author`, `tag`, `category`, `navigation`, `comments`, `poll`, `paywall`, `engagement`, `richtext`, `feed`, `newsletter`

**Sitemaps:** every website serves `/api/sitemap` (plus `/api/sitemap/[chunk]`:
`news`, `pages`, `articles-YYYY` per past year, `articles-YYYY-MM` per month
of the current year in `index` mode) through
`createSitemapHandlers` from `@wepublish/feed/website` — TanStack tenants serve
`/sitemap.xml` + `/sitemap/<chunk>` through its Fetch API twin
`createSitemapFetchHandlers`, with `/api/sitemap` 301ing there. Per-media settings
(`mode: 'single' | 'index'`, `pageUrls`, `homepageSlug`, `filterArticle`,
`filterPage`, url hooks) live in `apps/<app>/src/sitemap.ts`. Fetch with the lean `Sitemap*`
documents (`libs/website/api/src/lib/schemas/sitemap.graphql`), never
`ArticleList`, and leave peered articles out. `<loc>` urls are percent-encoded
in `xml.ts`, because the API returns page and article urls with raw slugs. `generateSitemap` is deprecated.

**Audience engagement** (`libs/engagement/{api,editor,website}`): banners,
newsletter/membership prompts and metered content gates are one
`EngagementRule` model with ordered `EngagementStage`s (by `afterArticles`,
the articles a reader already read in `meterWindowDays`) and their actions.
Only the last stage may be `HARD` (cut the article to `previewBlocks`). A stage can show a
block template (`blockTemplateId`) instead of its texts, banners included.
A rule's readers are `audiences` (shown to, everyone when empty) minus
`excludedAudiences`, from the segments `ANONYMOUS`, `MEMBERS` (narrowed by
`audienceMemberPlans`), `PAYWALL_BYPASSED` and `UTM` (`audienceUtm`
`key=value` params; the website keeps the landing page's `utm_*` params in the
session cookie `wep_utm` and sends them as `utm` — client-sent on purpose).
`evaluate.ts` orders the prompts: `priority` (an editor "show this first"
override), then the more specific rule (narrower audience, pages only), then
the newest; the website shows at most one per slot (banner, modal, in-article)
in `resolve-engagement.ts`. The editor mirrors this order to show conflicts
(`engagement-conflicts.ts`) — change both together. A `NEWSLETTER`
requirement is a newsletter wall (the only one a newsletter-goal rule may end
in): `signUpForNewsletter` (with a challenge for anonymous readers) signs the
email up with the Mailchimp integration and answers a signed `newsletterToken`
(valid a year), which the website keeps in the `wep_newsletter` cookie and sends
with `viewArticle` and `engagementPrompts`; it passes the wall and silences
newsletter-goal rules.
**Paywalls stay their own model** (`libs/paywall`): they are attached per
article (`Article.paywallId`), check specific member plans and bypass tokens,
and the website and peering still read `Article.paywall`. Who gets every block
is decided once in `evaluateArticleAccess` (`libs/article/api`): privileged
readers, then an active *enforced* paywall alone, then the metered rules
(paywalled articles are left out of them; feeds only follow `feedPaywalledContent`, see
[gotchas](../.claude/docs/gotchas.md)). In the editor, paywalls live under
Audience Engagement (`/audience-engagement/paywalls`, forms still in
`apps/editor/src/app/routes/paywall`); the Articles menu only links there, and
old `/articles/paywalls` links redirect.

**llms.txt:** every website serves `/llms.txt` from the same `src/sitemap.ts`
config, so its `filterArticle`, `filterPage` and url hooks apply. It follows
llmtxt.info/best-practices: one H1, a factual `description` blockquote (an
encyclopedia opener, not a slogan), a "Last updated" line, one H2 per CMS
navigation (published pages only when there is none), the 10 latest articles,
one-sentence notes, no login/signup/profile URLs. Next tenants: `pages/api/llms.ts` with
`createLlmsTxtHandler`, reached through the `/llms.txt` rewrite in the shared
`libs/utils/website/src/next/next.config.js`. TanStack tenants:
`src/routes/llms[.]txt.ts` with `createLlmsTxtFetchHandler` — port it when
migrating a tenant. Documents: `libs/website/api/src/lib/schemas/llms.graphql`.

The Next `onRequestError` drops Next's own 4xx `ApiError`s (malformed or
oversized bodies) so they do not reach Sentry.

**Feeds:** Next tenants export `createFeedHandler(getFeed, format)` from
`@wepublish/feed/website` in `pages/api/{rss,atom,json}-feed.ts` (with
`api: { bodyParser: false }` in `config`); TanStack tenants use `feedHandler`
from `@wepublish/utils/website/tanstack/server`. Both answer a failed feed query with
an uncached 502 and report the error to Sentry instead of throwing.
Every `apps/<app>/src/feed.ts` loads its items with `queryFeed`
(`FeedArticleList`, `libs/website/api/src/lib/schemas/feed.graphql`), never
`ArticleList`: the feed items carry the article body — rich text, subtitles,
quotes and images with captions, flex blocks inlined — as `content:encoded` /
Atom `content` / `content_html`. Free articles go out in full, peered articles
with their lead only; for an active paywall the medium's `feedPaywalledContent`
setting (editor Settings → Feeds: `lead` (default), `visible` =
`paywall.hideContentAfter` blocks, `full`) decides. The Schweizer
Mediendatenbank ingests online sources from these feeds.

### Business Domain Libraries

`membership`, `payment`, `user-subscription`, `member-plan`, `crowdfunding`, `mail`, `event`, `consent`, `print-issue`, `gift-code`

One-off products (gift codes, behind the `gift-codes` feature; API and editor only so far, the website and a gift block come later) sell through the sellable contract in `libs/payment/api/src/lib/sellable/`: an invoice with `sellableKind` set and no subscription, one `SellableHandler` per kind registered in `SellableRegistry`, fulfilled and revoked by listeners added with `InvoicePaidNotifier.register()` (the `INVOICE_PAID_LISTENER` token is gone). See [docs/gift-codes/01-selling-things.md](../docs/gift-codes/01-selling-things.md).

### Infrastructure Libraries

`dragonfly`, `kv-ttl-cache`, `website-revalidation`, `public-content-cache`, `tracking-pixel`, `media-transform-guard`, `google-analytics`, `health`, `system-info`, `stats`, `session`, `settings`

## Database

- **PostgreSQL 18** via **Prisma 7**
- Schema: `libs/api/prisma/schema.prisma`
- Uses Prisma views for article revision states: `ArticleRevisionPublished`, `ArticleRevisionPending`, `ArticleRevisionDraft`
- Full-text search via Prisma preview feature
- Metadata stored as key-value `Property` relations on articles, pages, subscriptions, users

## GraphQL Architecture

- **Code-first** approach using NestJS `@nestjs/graphql` decorators
- Each domain module defines its own models, resolvers, and services
- **Dataloader pattern** used extensively to prevent N+1 queries (e.g., `ArticleDataloaderService`)
- Generated schema: `schema-v2.graphql`
- Frontend typed documents generated via **GraphQL Code Generator** (`codegen.yml`)

## Data Flow

```
Frontend (Apollo Client)
  → GraphQL Request
    → NestJS Resolver (auth/permission guards)
      → Service (business logic)
        → Prisma (database query)
          → PostgreSQL
```

## Authentication & Authorization

- JWT-based authentication
- Decorators: `@Public()` (no auth), `@CurrentUser()` (inject session), `@Permissions(...)` (RBAC check)
- Permission constants: `CanCreateArticle`, `CanDeleteArticle`, `CanPublishArticle`, `CanGetArticle`, etc.
- `@PreviewMode()` for draft content access
- API keys (`libs/api-token`, editor «API Keys»): `Authorization: Bearer wep_…`, stored as a salted argon2id hash and found by their visible `prefix` (never look one up by hash), scopes are permission IDs, they expire (≤ 3 years) and the API announces the expiry in the `wepublish-api-key-expiration` response header. Never send them with the peering user agent: that path only reads peering tokens and refuses the key. A key acts on behalf of the user who created it, checked on every call and never cached (`ApiTokenService.resolveToken`): no creator, an inactive one, or one without `CAN_CREATE_API_TOKEN` is a 401, and the session's permissions are the key's scopes the creator still holds. The audit log records the key and that user. `@CurrentUser()` returns an `AuthSession`, not a `UserSession`, so never read `session.user` in a resolver: use `actorOf(session)` to record who did something (user or key creator; 403 for a peering token), `actorUserIdOf(session)` where a legacy peering token may act too (it records nobody; articles, pages), `requireSessionUser(session)` / `requireUserSession(session)` for the caller's own account (403 for any key or token), and `userSessionOf(session)` where a key is simply not the caller (public mutations, "is this mine" fields), all in `libs/authentication/api/src/lib/session-user.ts`. A record that keeps a "done by" user keeps the key beside it in a nullable `…ByApiTokenId` column (invoices, delivery preferences and bulk changes, print issues and their deliveries): services take the `SessionActor` and write both, and the editor adds «via API-Schlüssel «name»» to the person. A new "done by" column gets the same sibling. `ApiToken.creatorState` (ok / blocked with a reason / limited with the missing scopes) exposes that same check (`ApiTokenService.creatorCheck`) to the key list, which shows «Blockiert» and the missing permissions; it is not part of `ApiTokenStatus` and cannot be filtered on.
- External apps (`libs/external-apps`) that read the API bring their own API key with the minimal scopes, kept in the app. `ExternalApps.apiTokenId` records which key, so the Apps dashboard and the app's edit page warn 30 days before it expires and once it is expired or revoked. The key is linkable and its metadata visible only to editors who see it in the API keys list.
- Per-medium feature toggles (`libs/features`, state from We.Publish One): `@Feature('key')` in the API, `useFeature` / `FeatureControl` in the editor — see [conventions.md](conventions.md#feature-toggles-per-medium)

## Import Aliases

All imports use `@wepublish/` path aliases defined in `tsconfig.base.json`:

```typescript
import { ArticleModule } from '@wepublish/article/api';
import { PrismaModule } from '@wepublish/nest-modules';
import { Button } from '@wepublish/ui';
```
