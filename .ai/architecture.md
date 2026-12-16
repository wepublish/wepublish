# We.Publish Architecture

## Overview

We.Publish is a headless CMS platform for publishers, built as an Nx monorepo. It consists of a GraphQL API backend, an admin editor UI, a media server, and multiple website frontends for different publishers.

## Editor

**The editor is client-rendered — there is no SSR.** `nx build editor` produces
two bundles: `browser` (the Vite client bundle) and `server`. The server is a
small Express host ([apps/editor/server.ts](apps/editor/server.ts), whose app is
built in [src/server-app.ts](apps/editor/src/server-app.ts)) that serves the
static browser bundle and, in `src/main.server.ts`, splices a
`<script type="application/json">` settings blob into `index.html` before
`</head>` — that is how runtime env (`API_URL`, `COLLAB_URL`, `SENTRY_DSN`, `APP_NAME`) reaches
the client. It does not render React. Do not mistake `server.ts` for SSR, and do
not add `renderToString` there expecting the app to hydrate.

**Collaborative forms.** Edit and singleton forms built with the form builder
open a websocket to `collab` at
`<collabURL>/v1/collab?room=<resource>[:<id>]`; `main.server.ts` builds
`collabURL` as `<COLLAB_URL>/<APP_NAME lowercased>`, i.e.
`wss://<collab host>/<tenant>` (one collab server serves every tenant). Without
`COLLAB_URL` or a slug `APP_NAME`, or when the form is read-only, the form does
not connect. `collab` admits a connection only with a two-minute ticket from
`createCollabTicket` (needs the resource's write permission in
`CollabResources`, `@wepublish/permissions`), checked against that tenant's
JWKS. It never touches the database. Forms that hold secrets, money, access or
other people's data pass `collab: false`. The editors of a room sync the Y doc
among themselves, sealed with the room key from `collabRoomKey`; collab relays
frames it cannot read and keeps nothing, so an unsaved draft dies with the
room's last client. In the Y doc,
plain string and textarea leaves live in the `shared` map as `Y.Text` and
richText leaves as `Y.XmlFragment` (a present key means the leaf is seeded),
with a SHA-256 fingerprint of the value each was seeded or last saved from in
the `base` map; every other leaf is a whole JSON value in `draft`, last writer
wins. Awareness carries `user` (stamped by each receiver with the identity
the server names), `focus` (a leaf path)
and `cursor` (`{anchor, head}` relative positions), which tiptap's caret
extension and the text-input overlay in `libs/form/editor/src/lib/collab` both
read.

## Website endpoints

**Sitemaps:** every website serves `/api/sitemap` (plus `/api/sitemap/[chunk]`:
`news`, `pages`, `articles-YYYY` per past year, `articles-YYYY-MM` per month
of the current year in `index` mode) through
`createSitemapHandlers` from `@wepublish/feed/website` — TanStack tenants serve
`/sitemap.xml` + `/sitemap/<chunk>` through its Fetch API twin
`createSitemapFetchHandlers`, with `/api/sitemap` 301ing there. Per-media settings
(`mode: 'single' | 'index'`, `pageUrls`, `homepageSlug`, `filterArticle`,
`filterPage`, url hooks) live in `apps/<app>/src/sitemap.ts`. Fetch with the lean `Sitemap*`
documents (`libs/website/api/src/lib/schemas/sitemap.graphql`), never
`ArticleList`, and leave peered articles out. Articles come from the api's
`sitemapArticles` query, one call per sitemap file that reads titles and dates
only; `articles` loads every revision in full and stalls the api at that size. `<loc>` urls are percent-encoded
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
override), then the more specific rule (narrower audience, pages only; "all
but members" before "all but anonymous", as master's banners), then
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
(paywalled articles are left out of them; see
[gotchas-api](../.claude/rules/gotchas-api.md)). In the editor, paywalls live under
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
Feed items carry the article's lead only (`content:encoded` / Atom `content` /
`content_html`), never its body, whatever the query loaded. That is deliberate:
the full text shipped in #3365 and was taken back, so don't "fix" it.

## Sellable products

One-off products (gift codes, behind the `gift-codes` feature; API and editor only so far, the website and a gift block come later) sell through the sellable contract in `libs/payment/api/src/lib/sellable/`: an invoice with `sellableKind` set and no subscription, one `SellableHandler` per kind registered in `SellableRegistry`, fulfilled and revoked by listeners added with `InvoicePaidNotifier.register()` (the `INVOICE_PAID_LISTENER` token is gone). See [docs/gift-codes/01-selling-things.md](../docs/gift-codes/01-selling-things.md).

## Authentication & Authorization

- JWT-based authentication
- Decorators: `@Public()` (no auth), `@CurrentUser()` (inject session), `@Permissions(...)` (RBAC check)
- Permission constants: `CanCreateArticle`, `CanDeleteArticle`, `CanPublishArticle`, `CanGetArticle`, etc.
- `@PreviewMode()` for draft content access
- API keys (`libs/api-token`, editor «API Keys»): `Authorization: Bearer wep_…`, stored as a salted argon2id hash and found by their visible `prefix` (never look one up by hash), scopes are permission IDs, they expire (≤ 3 years) and the API announces the expiry in the `wepublish-api-key-expiration` response header. Never send them with the peering user agent: that path only reads peering tokens and refuses the key. A key acts on behalf of the user who created it, checked on every call and never cached (`ApiTokenService.resolveToken`): no creator, an inactive one, or one without `CAN_CREATE_API_TOKEN` is a 401, and the session's permissions are the key's scopes the creator still holds. The audit log records the key and that user. `@CurrentUser()` returns an `AuthSession`, not a `UserSession`, so never read `session.user` in a resolver: use `actorOf(session)` to record who did something (user or key creator; 403 for a peering token), `actorUserIdOf(session)` where a legacy peering token may act too (it records nobody; articles, pages), `requireSessionUser(session)` / `requireUserSession(session)` for the caller's own account (403 for any key or token), and `userSessionOf(session)` where a key is simply not the caller (public mutations, "is this mine" fields), all in `libs/authentication/api/src/lib/session-user.ts`. A record that keeps a "done by" user keeps the key beside it in a nullable `…ByApiTokenId` column (invoices, delivery preferences and bulk changes, print issues and their deliveries): services take the `SessionActor` and write both, and the editor adds «via API-Schlüssel «name»» to the person. A new "done by" column gets the same sibling. `ApiToken.creatorState` (ok / blocked with a reason / limited with the missing scopes) exposes that same check (`ApiTokenService.creatorCheck`) to the key list, which shows «Blockiert» and the missing permissions; it is not part of `ApiTokenStatus` and cannot be filtered on.
- External apps (`libs/external-apps`) that read the API bring their own API key with the minimal scopes, kept in the app. `ExternalApps.apiTokenId` records which key, so the Apps dashboard and the app's edit page warn 30 days before it expires and once it is expired or revoked. The key is linkable and its metadata visible only to editors who see it in the API keys list.
- Per-medium feature toggles (`libs/features`, state from We.Publish One): `@Feature('key')` in the API, `useFeature` / `FeatureControl` in the editor — see [conventions.md](conventions.md#feature-toggles-per-medium)
