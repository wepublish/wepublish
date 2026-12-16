---
paths:
  - "libs/*/website/**"
  - "libs/tenants/**"
  - "apps/*/pages/**"
  - "apps/*/src/routes/**"
  - "apps/*/src/components/**"
  - "apps/*/next.config.js"
  - "apps/*/vite.config.mts"
  - "apps/*/proxy.ts"
  - "docker/check-nitro-output.js"
  - "tools/tanstack-*.mjs"
---

# Gotchas — websites

Load-bearing constraints that only matter when working on the websites. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ TanStack tenants' `vite dev` dies on a fresh dependency cache

With an empty or invalidated Vite cache (`--force`, a new lockfile, a new
worktree), the client dependency scan of `apps/website-example` (and the other
TanStack tenants) picks up `@sentry/profiling-node` / `@sentry/nextjs` and the
optimizer fails with `UNLOADABLE_DEPENDENCY … sentry_cpu_profiler-*.node`; the
server never answers. A warm cache hides it. Builds are fine (`ssr.external`).
Workaround until the config excludes them: run `vite dev` with a wrapper config
that adds those three `@sentry/*` packages to `optimizeDeps.exclude`.

---

### ⚠️ The page cache hands Next a fake `lastModified`

`page-cache.js` returns "now" for a fresh page and `1` for a stale one. Next
16.1.7 knows a route's `revalidate` only from the prerender manifest or its own
renders, and assumes **1 s** for every other path — every `fallback: 'blocking'`
article read by a second pod (verified 2026-10-01). The handler is plain
CommonJS (Next `import()`s it unbundled) and is reached via two spellings of
`serverDistDir`, hence `resolve()` in `cacheFor`. Pinned by
`page-cache-handler.spec.ts` (drives Next's real `IncrementalCache`).

---

### ⚠️ Unpublished articles must answer 200, never 404 — the preview needs that page

The editor preview (iframe or window, `?preview`) opens the article's public
URL and only then logs in and fetches the draft in the browser
(`with-jwt-handler.tsx`). A 404 for "no visible version" renders the 404 page
instead, and the preview of every never-published article goes blank
(customers have hit preview regressions repeatedly). Visitors get
[`ContentUnavailable`](../../libs/content/website/src/lib/preview-unavailable/content-unavailable.tsx)
instead: `noindex` plus a note, never shown with `?preview`, admin-bar preview
mode or a login that may preview. The API likewise keeps returning unpublished
articles to anonymous callers (external draft readers).

Pinned by `content-unavailable.spec.tsx` and `preview-unavailable.spec.tsx`;
verified end to end 2026-10-02 (24 browser cases incl. hauptstadt, iframe,
popup, session cookie, `SHOW_PENDING_WHEN_NOT_PUBLISHED`).

---

### ⚠️ The editor's preview iframe cannot keep the session cookie — it needs the sessionStorage copy

[`SessionProvider`](../../libs/utils/website/src/lib/session.provider.tsx)
keeps the website session in the `auth.token` cookie (`SameSite=strict`). In
the editor's in-editor preview the website runs in a **cross-site** iframe
(`editor-<medium>.wepublish.cloud` around e.g. `tsri.ch`), and browsers drop
that cookie there. The JWT handshake then succeeds, but every following request
goes out without a session and the banner says "Du siehst die veröffentlichte
Version" (prod, 2026-10-06; reproduced in Chromium, Firefox and WebKit: cookie
not stored, 0 authenticated API requests). Locally it works, because
`localhost:3000` and `localhost:4204` are the _same site_ — ports do not count.
Reproduce with a host page on `127.0.0.1` around `localhost:4204`.

A framed page therefore also writes the token to `sessionStorage`, which
`authLink` falls back to. Making the cookie `SameSite=None` instead would loosen
it for every page and is partitioned or blocked in some browsers. Writing
`sessionStorage` for _top-level_ pages too breaks logout: it only clears the
browser side, so a per-tab copy would keep other tabs logged in (and in preview
mode) after logging out in one.

**Load-bearing:** the `isFramed()` checks in `session.provider.tsx` and
`hasFramedSession()` in `use-preview-auth-state.ts`, and
`sessionStorage.removeItem` on logout.

Pinned by `session.provider.spec.tsx` and `preview-status-banner.spec.tsx`.

The same reason makes a bare `…?preview` website URL useless anywhere else (new
tab, the editor tab, a colleague): no opener, no frame, so no handshake and no
login. The editor's "copy preview link" therefore copies an **editor** link
(`/articles/edit/:id?preview=<device>`, `editorPreviewLink` in
`apps/editor/src/app/previewFrame.tsx`). Don't switch it back to the website
URL or put the JWT into a URL; a login token in history and chat is the leak
the handshake exists to avoid.

---

### ⚠️ The content wrapper's column is `minmax(0, 1fr)`, not the implicit `auto`

The editor preview loads at desktop width and its mobile/tablet buttons only
shrink the same iframe. `ImageBlock` pins each caption to a measured px width;
with an `auto` column, every other block's still-wide caption holds the column
open while one re-measures, so they settle on viewport − left padding. Verified
2026-11-19 on a hauptstadt article: 1000 → 390px left the page 406px wide
(captions 374px, right padding gone); a fresh 390px load and a one-image article
were fine. Real phones never shrink, so only the preview showed it.

Remounting the iframe per device would reload it and lose the scroll position.

**Load-bearing:** `grid-template-columns: minmax(0, 1fr)` in
[`content-wrapper.tsx`](../../libs/content/website/src/lib/content-wrapper/content-wrapper.tsx).

Pinned by `content-wrapper.spec.tsx`.

---

### ⚠️ Next never re-renders a stale page for a prefetch, so the page lock expires early

[`page-cache.js`](../../libs/utils/website/src/lib/page-cache/page-cache.js)
gives the pod that takes `page-lock:<build>:<path>` the stale copy so Next
re-renders it, and every other pod the same copy as fresh. Next 16 skips that
re-render for `purpose: prefetch` requests (`response-cache/index.js`), yet the
handler takes the lock for them too. With a prefetch every 5 s after an edit,
both pods served the old article as fresh for 61 s (E2E 2026-10-02). So the lock
stores its start time and other pods only wait 3 s (`RENDER_GRACE_MS`). A pod
that handed out the stale copy then serves it as fresh for 30 s unless the
render stored the page (`RENDER_BACKOFF_MS`; Next's own error backoff needs the
route's `cacheControl`, which only the rendering process knows) — but not after
a prefetch, which the handler reads from `ctx._requestHeaders.purpose` (Next
builds one handler per request).

**Load-bearing:** the timestamp in `acquireLock`, the `lockedSince` check and
the prefetch exception around `startRender`; "the lock owner always renders" is
not true. Pinned by `page-cache.spec.ts` and `page-cache-handler.spec.ts`.

---

### ⚠️ 404s and 5xx are `no-store` only through a `writeHead` patch

`next.config.js` sends `s-maxage=59` for `/:path*` and Next never replaces a
`Cache-Control` already set (`pages-handler.js`); without it Next still sends
`s-maxage=1` for `notFound`, and a 500 (api down while a page renders for the
first time) went out as `public, s-maxage=59` (verified end-to-end 2026-10-02).
`register()` in `libs/utils/website/src/next/sentry/instrumentation.ts` makes
every 404 and 5xx `private, no-store, max-age=0` (`error-no-store.ts`, same
folder) so Cloudflare never keeps one. Pinned by `error-no-store.spec.ts`;
nothing checks the wiring in CI (verified end-to-end 2026-10-01).

---

### ⚠️ A missing article is not always a 404: `revalidateFor` tells it from a failing api

`article(slug)` for a never-published article answers `Cannot return null for
non-nullable field ArticleRevision.id` (or `Article.latest`), code
`INTERNAL_SERVER_ERROR` without `status` — exactly like a Prisma pool timeout —
and the website clients use `errorPolicy: 'all'`. The preview needs that page as
an empty 200 (see above), so `revalidateFor(content, errors)` keeps it 60 s.
Without content it throws on every other error that is not a 4xx
(`extensions.status`, or `extensions.originalError.statusCode` for 400/401/403/422),
so Next keeps the previous page instead of storing an empty one for every pod —
except during `next build` (`NEXT_PHASE`), which prerenders `index.tsx`.

**Load-bearing:** `HIDDEN_CONTENT` in `revalidate-for.ts` — without it the first
view of an unpublished article (the editor preview) is a 500 and an unpublished
article stays served stale — and the `, article.errors` / `, page.errors`
argument in every app. Pinned by `revalidate-for.spec.ts` (shapes checked against
`@nestjs/apollo` 13.2 and the real SDL, 2026-10-02); nothing checks that an app
passes `errors`.

---

### ⚠️ Tenant request interceptors are `proxy.ts`, never `middleware.ts`

A `middleware.ts` runs on the Edge runtime, and since Next 16.4 (#3195) its
bundle also pulls in our `cacheHandler`
(`libs/utils/website/src/lib/page-cache/page-cache-handler.js`). That brings in
`@redis/client` → `@node-rs/xxhash`, whose browser build needs
the uninstalled `@node-rs/xxhash-wasm32-wasi`, so `nx build <tenant>` fails
with _Module not found_. `proxy.ts` (`export function proxy`) runs on Node and
builds fine; every tenant uses it.

---

### ⚠️ A tenant `BaseTeaser` override must fall back to block-content's `BaseTeaser`, never `Teaser`

`Teaser` from `@wepublish/block-content/website` is a dispatcher: it renders
the builder's `blocks.BaseTeaser`. An override registered as `BaseTeaser` that
falls back to `<Teaser>` renders itself forever. Server rendering never ends,
the pod's memory climbs until it is killed, and Cloudflare shows 504 for the
page and 502 for everything else in the meantime (2026-11-18, bajour: every
unstyled teaser-list block, because `TeaserListBlock` passes no `numColumns`).
Fall back to the concrete `BaseTeaser` export instead, as munotgloeggli does.
`bajour.spec.tsx` shows how to test it without hanging the runner: a context
guard that throws if the override re-enters itself.

---

### ⚠️ An inline script in a route's `head()` re-runs on every navigation

`head()` can return `scripts`, and `RouterManagedScriptTag` takes `children`,
so an inline snippet type-checks and server-renders correctly. It is still the
wrong home for anything that must run once.

`HeadContent` is a `"use client"` component that renders those tags from
reactive router state, on the server *and* the client. Measured on the built
server: a counter in the root route's `head().scripts` read 1 after hydration,
then 2 and 3 after two client-side navigations, with the `<script>` tags
piling up in `<head>`. Being identical across routes does not help — the tag
is re-rendered per match.

So analytics initialisers (`gtag('config')`, the GTM init push, the Plausible
shim) stay in the `Analytics` component. They are not idempotent, and moving
them would double-fire them on every navigation.

They run during HTML parsing, before hydration, so none of them may touch the
DOM. The classic GTM IIFE inserts `gtm.js` before the first `<script>` — on a
TanStack page that is an SEO `ld+json` inside React's tree — and every page
failed hydration (React #418) and re-rendered client-side with doubled head
tags (hauptstadt, 2026-12). GTM is next/third-parties' shape instead: an
init push plus `<script async src>`, which React hoists. Piwik's snippet
(flimmer) still uses `insertBefore`.

For a one-shot bootstrap — `window.PUBLIC_ENV`, `window.WEBSITE_SETTINGS` —
use `ScriptOnce` from `@tanstack/react-router`. It renders server-side only,
carries the CSP nonce from `router.options.ssr.nonce`, and appends
`document.currentScript.remove()` so nothing survives in the hydrated DOM.

---

### ⚠️ A TanStack build that works locally can still ship a broken `.output`

[`apps/gruppetto/vite.config.mts`](../../apps/gruppetto/vite.config.mts) aliases
two specifiers to their ESM equivalents in `resolve.alias`. They look
redundant — nothing in the app imports React from a CJS module, and the build
is green without them.

Vite externalises `react` for the SSR environment. Rolldown then inlines any
CJS dependency it cannot externalise safely and emits a literal
`__require("react")` inside it, which nitro's second pass cannot rewrite. The
call resolves against `node_modules` on disk, and `.output` ships without one,
so every SSR render dies with `Cannot find module 'react'` — while `nx build`
exits 0. The offenders here are `react-transition-group/cjs` (reached through
MUI) and `use-sync-external-store/shim` (reached through `swr` and
`@tanstack/react-store`). Upstream closed this as working-as-intended:
[rolldown#10643](https://github.com/rolldown/rolldown/issues/10643).

Whether it happens depends on whether the package is reachable from the **root**
`node_modules`. A workspace carrying hoisted leftovers from the npm era
resolves them to their ESM builds and never reproduces it; CI's clean
`pnpm install --frozen-lockfile` does. To reproduce a CI build locally,
`git archive` the branch into a temp directory and install there — do not trust
your own `node_modules`.

Do **not** "fix" it by adding `react` to the nitro `traceDeps`. The require then
resolves to a second React copy, hooks fail against the bundled copy's
dispatcher, and SSR degrades to an empty shell while still returning 200.
`ssr.noExternal: ['react']` removes the require too, but hands react-dom/server
its own copy and every render dies on a null hook dispatcher — hence the
aliases.

[`docker/check-nitro-output.js`](../../docker/check-nitro-output.js) runs in the
`build-website-tanstack` stage and fails the image build on any specifier —
`require()`, dynamic `import()` or static `import ... from` — that is neither
bundled, traced, nor a node builtin. The same bug hid
`@sentry/server-runtime-injection`, which `@sentry/node` imports and nitro did
not trace, and later `@sentry/tanstackstart-react`, which the `--import`
preload resolves at runtime from a build of its own.

---

### ⚠️ A migrated tenant can pass every gate and still render the wrong page

mannschaft.com, cültür.ch and ganzgraz.at each shipped a regression that
survived `nx build`, `lint`, `typecheck`, the specs,
[`docker/check-nitro-output.js`](../../docker/check-nitro-output.js) and
[`tools/tanstack-route-parity.mjs`](../../tools/tanstack-route-parity.mjs).
Verified live on 2026-11-04: munotgloeggli.ch and ganzgraz.at served MUI's
default pink `#e91e63` ten and twelve times in their rendered `<style>`, with
their configured primary (`#dc0d15`, `#4E2996`) present only inside the
`WEBSITE_SETTINGS` JSON; mannschaft.com logged `Not allowed to load local
resource: file:///wepublish/.output/server/_ssr/fonts/Plain-Light.otf`.

The route check asks whether every URL still answers. None of these changed a
status code. What was lost each time was something the Next `pages/_app.tsx`
or `pages/index.tsx` did that the shared route factories do not:
`settingsTheme` on `TenantProviders`, `thirdParty: {stripe}`, a
`DailyBriefingContext.Provider` that only the home page mounted, a
`styled(PageContainer)` wrapper, and a `fullWidth={false}` that a grep for the
component name read as "present, so copy the usual one".

**Load-bearing:** [`tools/tanstack-shell-parity.mjs`](../../tools/tanstack-shell-parity.mjs)
diffs those two file pairs per tenant and fails on anything the Next side
mentions and the TanStack side does not. Run it for every migration; it would
have caught five of the six. The sixth is the font URL — emotion emits
`@font-face` during SSR, where `import.meta.url` is a path on disk, so fonts
must be static asset imports and the proof is
`grep -r "file://" dist/apps/<tenant>/.output/server` finding nothing.

Only `ganzgraz`, `munotgloeggli`, `glocal` and `demo` take `settingsTheme`; every other tenant's
`createTheme: () => theme` ignores it deliberately, so wiring the prop
elsewhere is a behaviour change, not a fix.

### ⚠️ MUI 9 silently drops compound override keys and classes

MUI 9 Button resolves only `root`, `<variant>`, `size<Size>`, `colorInherit`,
`disableElevation`, `fullWidth`, `loading` — `containedSizeLarge`,
`textPrimary`, `outlinedSecondary` etc. in `styleOverrides` do nothing, and the
matching classes (`.MuiButton-textSecondary`) are no longer rendered; Tabs'
`.MuiTabs-flexContainer` is now `.MuiTabs-list`. Most production sites already
run MUI 9 (measured 2026-12-12: tsri, bajour, wnti, flimmer, reflekt), so these
dead styles are already gone there — "restoring" them in a migration changes
the live look. Only hauptstadt's production still showed its Button overrides,
so its theme has them as `MuiButton.variants`
(`{ props: { variant: 'outlined', color: 'primary' }, style }`, #3481). Measure
production before reviving one.
