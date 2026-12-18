# Migrating a tenant website to TanStack Start

> **Not loaded into every session.** This file is deliberately absent from the
> `@` include list in `.ai/tech-stack.md` — that set is already over its size
> budget. Read it when you touch `apps/gruppetto`, when you migrate the next
> tenant, or when you replay this migration after a rebase.

This is a **replay playbook**, not a write-up. It assumes you are redoing the
migration onto a master that has moved, which is the normal case: every replay
so far has been slowed down less by the migration itself than by master having
quietly changed one of the facts the migration rests on.

So: run the pre-flight first, read what drifted, then follow the steps.

---

## 0. Replay in short

```bash
node tools/tanstack-preflight.mjs            # what changed on master since last time
node tools/split-utils-website-imports.mjs   # PR1: re-route call sites (idempotent)
pnpm nx run-many -t typecheck --exclude=editor
# ... PR2 work ...
pnpm nx run gruppetto:build
PORT=4202 API_URL=https://api-<tenant>.wepublish.works \
  node dist/apps/gruppetto/.output/server/index.mjs &
node tools/tanstack-route-parity.mjs --tag "<a tag that exists>"
```

Three scripts carry the replay. Prefer fixing **them** over editing this prose
when something drifts — a stale script fails loudly, stale prose does not.

| Script | Answers |
| --- | --- |
| `tools/tanstack-preflight.mjs` | do this playbook's assumptions still hold? |
| `tools/split-utils-website-imports.mjs` | route every `@wepublish/utils/website` import to the right barrel |
| `tools/tanstack-route-parity.mjs` | does the migrated app serve what the Next app served? |

Previous attempts are tagged. `git show archive/tanstack-migration-v1:<path>`
is usually faster than rewriting a file from scratch — but **diff it against
master before trusting it**, because the drift is the whole problem (§6.1).

---

## 1. The shape: three barrels

```
@wepublish/utils/website            framework-neutral core   <- no next/*, ever
@wepublish/utils/website/next       Next pages router
@wepublish/utils/website/tanstack   TanStack Router/Start
@wepublish/utils/website/tanstack/server   server-only (cookies, headers, SSR Apollo, server-route handlers)
```

The two framework barrels **do not re-export the core**. That is deliberate: an
import line always says which world a symbol comes from, and a file that needs
both carries two imports. It costs 67 double-imports across the tenants and
buys a boundary the compiler enforces.

Dependency direction is strictly `next -> core` and `tanstack -> core`. Nothing
in the core may import either. The pre-flight checks this; `nx lint` does not.

`/tanstack/server` is reachable **only** from inside a `createServerFn` handler
or a literal `server: { handlers }` block — see pitfall 6.2.

On disk the three map one-to-one, so "which world is this file in" is answered
by its directory:

```
libs/utils/website/src/
  index.ts     lib/        framework-neutral core
  next.ts      next/       Next pages router (incl. next.config.js, sentry/instrumentation*)
  tanstack.ts  tanstack/   TanStack Router/Start
```

`lib/sentry/error-no-store.ts` stays in the core on purpose — both
instrumentations import it. `tools/move-next-into-subfolder.mjs` replays the
split and encodes that exception.

---

## 2. Next -> TanStack, conceptually

| Next | TanStack |
| --- | --- |
| `getStaticProps` | route `loader` against `context.apolloClient` |
| `pageProps.__APOLLO_STATE_V1__` | the router's own `dehydrate`/`hydrate` |
| `getStaticPaths` + `fallback:'blocking'` | nothing — render-on-demand is the default |
| `getInitialProps` needing cookies | `createServerFn` + `mergeApolloCache` |
| `getServerSideProps` | a loader plus a `no-store` rule in `src/start.ts` |
| `useRouter().query` | `useQueryParams()` (merges params + search) |
| `router.replace({query}, …, {shallow})` | `useReplaceSearch()` |
| `router.events.on('routeChangeComplete')` | watch `useRouterState({select: s => s.location})` |
| `_app.tsx` + `_document.tsx` | `src/routes/__root.tsx` + `src/app.tsx` |
| `_document`'s website-settings fonts | root `head()`: `links: googleFontLinks(fonts)`, `styles: customFontStyles(fonts)` from `@wepublish/utils/website/google-fonts` (uploaded fonts are `@font-face` rules, never Google) |
| `next.config.js#redirects()` | a route that throws `redirect()` |
| `next.config.js#headers()` | a path-based request middleware in `src/start.ts` |
| per-page `revalidate` | `contentCacheControl` on the content loader's response |
| `next.config.js#cacheHandler` | `withPageCache` wrapped around the fetch handler in `src/server.ts` |
| `instrumentation.ts` / `-client.ts` | `/tanstack/sentry` + `/tanstack/sentry/client` |
| `getPageShell` in `getStaticProps` | loader returns `{shell}`; `useWebsiteShell()` reads the deepest match |

**Apollo is per-request without any WeakMap.** `createStartHandler` calls
`getRouter()` once per request, and `getApiClient()` already builds a fresh
client whenever `window` is undefined — so one client per request on the
server, a warm singleton in the browser, and `apolloRouterOptions()` moves the
cache across the wire.

---

## 3. Ordered steps

Order matters; several steps leave the repo un-typecheckable if done early.

**PR1 — the split** (no TanStack, lands independently)

1. Add the `/next` path to `tsconfig.base.json` **before** splitting
   `index.ts`. `vitest.shared.ts` builds aliases from that file at config load,
   so an unmapped specifier fails every Vitest project, not just the typecheck.
2. Write `src/index.ts` (core) and `src/next.ts` (Next). Move the
   `Window.WEBSITE_SETTINGS` augmentation and the Google-Fonts builder into the
   core — a non-Next shell needs both and they were stranded in Next-only files.
3. `node tools/split-utils-website-imports.mjs`.
4. `pnpm nx run-many -t typecheck --exclude=editor` — expect 23/23.

**PR2 — the app**

5. Install the version triple (§4). Add `moduleResolution: "bundler"` +
   `module: "esnext"` to `libs/utils/website/tsconfig.json` **before** adding
   any file that imports `@tanstack/react-start/server`; the base tsconfig
   still uses legacy `node` resolution, which cannot read a package `exports`
   map.
6. Restore the `/tanstack` lib layer, then reconcile it against master.
7. Thread `sitemapPath` through `libs/feed/website`'s `render.ts` **before**
   touching the app's `src/sitemap.ts`, or that file will not typecheck.
8. Swap the app: delete `pages/`, `next.config.js`, `next-env.d.ts`,
   `instrumentation*.ts`; add `vite.config.mts`, `src/routes/**`, `src/start.ts`,
   `src/server.ts`, `src/router.tsx`.
9. Patch the stragglers the pre-flight finds (§6.1).
10. Build, boot, `tools/tanstack-route-parity.mjs`.
11. `node tools/tanstack-shell-parity.mjs <tenant>` — the route check proves
    every URL answers, not that the page still renders what it did. §6.0.

**PR3 — the playbook** (this file plus the scripts; no runtime impact)

---

## 4. Versions

The constraint is a triangle: **TanStack Start's vite peer**, **nitro's vite
peer**, and **what the workspace pins**. Re-derive it every replay — the
pre-flight does.

As of the last replay: vite 8.3.5, `@tanstack/react-start` 1.169.4,
`@tanstack/react-router` 1.170.46, `nitro` 3.0.260903-beta.

Two things that are easy to get wrong:

- `@tanstack/react-start` **1.168.61 is the last release peering `vite >=7`**;
  every 1.169.x peers `vite >=8`. If the workspace is on vite 7 you must pin to
  1.168.61 or bump vite.
- nitro's only `latest` tag is a **beta**. Stable `3.0.0` peers `vite ^7`, so on
  vite 8 the beta is the only option. `^3.0.0` does *not* match
  `3.0.260903-beta` under semver, so the beta needs an exact version.

Bumping vite is workspace-wide (every lib's Vitest run). `@nx/vite`,
`@nx/vitest`, `vitest`, `@vitejs/plugin-react` and all three Storybook builders
already accept `^8`.

---

## 5. SSR, SSG and ISR

**SSR** works out of the box, streaming.

**SSG** is `tanstackStart({ prerender })`, gated behind `PRERENDER=1` because it
needs a reachable API at build time. Not a regression — the Next app used
`paths: []` + `fallback: 'blocking'`, so it prerendered nothing either.

**ISR does not exist.** There is no `revalidate`, and `res.revalidate(path)` has
no equivalent. Two things replace it:

1. **The window** — a content loader sets its headers from
   `contentCacheHeaders`, which runs the same `revalidateFor()` the Next apps
   used: an hour for a static page, a minute for one with a live block, an API
   error or missing content, and sooner when a block is scheduled to change.
2. **Everything else** — a path-based request middleware in `src/start.ts`
   covers the routes with no content to judge, and leaves alone any response
   that already decided for itself. **Add every new route to `CACHE_RULES`** —
   a route that is missing gets the default, and for a user-specific page that
   means one visitor's HTML is served to another.
3. **The shared page cache** — `withPageCache` in `src/server.ts` runs the exact
   pod-local-LRU-in-front-of-Dragonfly the Next tenants use, invalidated by the
   namespace versions the API writes. It stores against the internal
   `x-page-cache-revalidate` header from step 1 (falling back to `s-maxage`)
   and strips it before the response leaves. No-ops without `REDIS_URL`.

**Every cacheable response sends exactly Next's
`public, max-age=59, s-maxage=59, stale-if-error=86400`.** Never put the
revalidate window into `s-maxage`: Cloudflare honours it, a publish never
purges the edge, and an edited article stayed stale there for an hour
(fazetten, gruppetto, 2026-11).

---

## 6. Pitfalls, indexed by symptom

Grep the error string.

### 6.0 The ones that ship green and break production

Every bug in this section passed `nx build`, `lint`, `typecheck`, the specs,
`check-nitro-output.js` **and** `tanstack-route-parity.mjs`, then broke a live
site. They are all the same shape: the Next page or `_app.tsx` did something
the shared factories do not, and the migration quietly dropped it.

Run `node tools/tanstack-shell-parity.mjs <tenant>` — it diffs
`pages/_app.tsx` against `src/app.tsx` and `pages/index.tsx` against
`src/routes/index.tsx` and names what went missing. It would have caught five
of the six below.

Then run both builds locally against the same API and
`node tools/tanstack-route-diff.mjs <tenant> --next http://localhost:4301 --tanstack http://localhost:4401`
(`--self-test` checks the tool itself). It replays every URL in
`e2e/visual/urls/<tenant>.json` plus the system routes against both servers
and reports every difference in status, redirect target, headers (cache-control
byte for byte), head metadata, visible text, images and internal links.

| What was lost | Symptom | Caught by |
| --- | --- | --- |
| `settingsTheme` on `TenantProviders` | the CMS palette does not apply; MUI's default pink shows up | shell parity |
| `thirdParty: {stripe}` in `extra` | payment forms have no publishable key | shell parity |
| `DailyBriefingContext.Provider` on the home page | the "latest newsletters" teaser renders empty | shell parity |
| `styled(PageContainer)` wrapper | the home page loses its column span | shell parity |
| `fullWidth={false}` read as "wrapper present" | the home page goes full-bleed | shell parity |
| `new URL(f, import.meta.url)` for fonts | `file:///…/.output/server/_ssr/fonts/…`, no webfont | §6.17 |
| `articleBySlugRoute()` with no props | related articles and comments under every reflekt article (its Next page rendered `ArticleContainer` alone) | nothing — rule 5 |

Two rules follow:

1. **Read the prop, not the identifier.** Checking that `ContentWidthProvider`
   appears in the Next page says nothing: `fullWidth` and `fullWidth={false}`
   are opposite instructions and both match a grep for the component name.
2. **Only `ganzgraz`, `munotgloeggli`, `glocal` and `demo` take `settingsTheme`.**
   Their `createTheme` merges it; every other tenant's is
   `createTheme: () => theme` and ignores the argument on purpose. `glocal` and
   `demo` have no tenant lib — the config is `apps/<app>/src/tenant-config.ts`
   (the Next `_app.tsx` read `settings?.theme`, which shell parity does not see), the
   pattern for a fresh `website-example` clone. Do not wire the prop into a tenant
   whose config does not read it — that is a behaviour change dressed as a fix.
3. **A tenant config with its own `builder.elements` loses them** when the
   app passes `extra={{ elements: { Link } }}`: `TenantProviders` spreads
   `extra` over the builder props, and `elements` is replaced, not merged.
   Spread the config's elements in — `{ ...tenant.builder.elements, Link }`,
   as `apps/reflekt/src/app.tsx` does.
4. **Every TanStack tenant needs a `/search` route**, linked or not. The
   shared `SearchPage` navigates to `'/search'`, typed against the app's
   generated route tree, so a tenant without the route fails `typecheck`
   inside the library (reflekt never had one in Next; it has one now).
5. **A factory's defaults are the generic page, not the tenant's.**
   `ArticlePage` renders related articles and comments unless the route passes
   `relatedTitle: null` / `commentsTitle: null`. Before accepting a factory's
   defaults, diff the deleted `pages/*.tsx` against the factory's component;
   `apps/reflekt/src/article-routes.spec.ts` pins reflekt's opt-out.

To see what the Next app actually rendered once it is gone: `git archive
<migration-commit>^ | tar -x -C <tmp>`, symlink the repo's `node_modules` in,
and run `node_modules/.bin/next dev apps/<tenant> --webpack -p 4300` with
`API_URL` set to the tenant's production API. `--webpack` is required —
Turbopack refuses a `node_modules` symlink outside its root.

`gruppetto` composes `WebsiteProvider` + `WebsiteBuilderProvider` by hand
instead of `TenantProviders`, so the shell-parity markers for the providers do
not apply to it.

### 6.17 `@font-face` resolves to a `file://` URL

The browser logs `Not allowed to load local resource:
file:///wepublish/.output/server/_ssr/fonts/<file>` and the page renders in a
fallback face.

`next/font/local` has no equivalent here, so the faces are declared by hand —
but **not** with `new URL('./fonts/x.woff2', import.meta.url).href`. Emotion
emits the `@font-face` block during SSR, and in the server bundle
`import.meta.url` is a path on disk, so that is what lands in the CSS.

Import the file instead:

```ts
import plainLight from './fonts/Plain-Light.otf';
// …
src: url('${plainLight}') format('opentype');
```

Vite rewrites a static asset import to the built URL at bundle time,
identically in the client and the server build. Verify on the output, not in
dev: `grep -r "file://" dist/apps/<tenant>/.output/server` must find nothing.

### 6.18 A shared page shows an old version on the TanStack tenants

The `tanstack/pages/*` ports are copies of the Next pages taken at migration
time. A later change to the Next page (a new layout, a feature flag, one more
prefetched query) does not reach them, and nothing fails. Seen with the reader
profile: the TanStack tenants kept the old cards after #3251, flag or not.

Keep a page's body in the core (`lib/components/…`) and let the `next/` and
`tanstack/` pages only fetch and wrap it, as the profile does now. When you
change a Next page, diff its `tanstack/pages/` twin — including the prefetch:
a flag read with `useWebsiteFeature` needs `FeaturesDocument` fetched on the
server, or SSR renders the "off" state.


### 6.19 A content 404 leaves with `public, max-age=59`

`tanstack-route-diff.mjs` shows every unknown slug (`/a/nope`, `/author/nope`,
`/signup` on a tenant without one) as
`next="private, no-store, max-age=0" tanstack="public, max-age=59, …"`, while
the splat route (`/deep/unknown/path`) and plain 404s come out right.

The request middleware in `start.ts` does set `no-store` for `status >= 400`
— but a content loader's headers (`runContentQueries` → `setResponseHeader`)
are applied to the response *after* that middleware ran, so the loader's
59 s window wins over the middleware's error rule. Every TanStack tenant
shipped this; Cloudflare keeps a 404 for a minute, and the page cache stores
it, which Next never did (`error-no-store.ts`).

`contentCacheHeaders` therefore answers a `status: 404` error with
`ERROR_CACHE_CONTROL` + `revalidate` 1 itself (zwoelf, 2026-12). Do not fix it
in the middleware — it cannot see the header that is set later.

### 6.20 The paywall hides one block too many

A paywalled article is one block shorter than on the Next build, at every
width; `tanstack-route-diff.mjs` sees nothing because the block *is* in the
HTML. The `ArticleWrapper` hides content with
`> :nth-child(n + hideContentAfter + 1)`, and on a TanStack tenant the
article element's first child is the SEO's `<script type="application/ld+json">`:
`next/head` moved it into `<head>`, React 19 hoists `<title>`, `<meta>` and
`<link>` but leaves an inline `<script>` where it is rendered. Every block
index shifts by one.

`Article` now renders `ArticleSEO` before the wrapper. Any other `nth-child`
rule on a wrapper that also contains a `<Head>` has the same problem — check
the DOM (`[...document.querySelector('article').children]`), not the JSX.

### 6.21 Redirects and caching that `next.config.js` did for free

Found porting tsri (2026-12), all invisible to `nx build` and the specs, all
shown by `tanstack-route-diff.mjs` or the redirect feature:

- **Trailing slashes.** Next answers `/a/` and `//x` with a 308 before any
  rule; TanStack canonicalises with a 307. tsri's `src/redirects.ts` does it
  in the request middleware, ahead of the `next.config.js` table.
- **The query string.** Next passes it on to every redirect destination.
  `redirectRoute` now throws with `search: true`; a middleware table appends
  `url.search` itself.
- **`?jwt=` that the API refuses.** Next's `handleJwtLogin` answered 302 to
  `/login?error=…`; the TanStack one returned 200 and left it to the client.
  It now throws that redirect too (TOTP still falls through to the client).
- **`public/` files.** nitro sends no `cache-control` for them; Next's
  `/:path*` header gave them the 59 s window. `routeRules` per file in
  `vite.config.mts`, built from `readdirSync('public')`.
- **A CMS page Next sent `no-store`** (`/mitmachen` once its Next route was
  deleted): served by `$slug` the content loader's header wins over the
  middleware (§6.19), so it needs its own route whose loader queries the
  router client directly.
- **Two `<link rel="canonical">`** on a paginated tag page: `next/head`
  kept the last per `key`, React 19 hoists both (like §6.9). `TagSEO` takes
  the paginated `canonicalUrl` now.

### 6.22 A rule that never applied on Next applies now

Every tsri article came out 24 px shorter. `TsriArticle` had
`& :is(${SidebarContentWrapper}) + * { margin-top: -24px }`; Next's SWC
emotion transform minifies `& :is(` to `&:is(` (the space is the descendant
combinator), so production compiled it to a selector that never matches.
`@emotion/babel-plugin` keeps the space, so on TanStack the rule finally
worked. The baseline is what readers see: the rule was deleted, not "fixed".
Before porting a tenant, `git grep -nE '(&|\}) +:' libs/tenants/<tenant>`
and look each hit up in the Next build's CSS: where the space is gone, the
rule never applied in production. (`& :` is confirmed, and so is `${X} :is(`:
bajour's chunk had `"> ",CommentHeader,":is("`, so its moderation rule went;
hauptstadt's are still to check.)

### 6.23 A small SVG background disappears

Vite inlines assets under 4 KB as data URIs, and an SVG one is
`data:image/svg+xml,%3csvg … xmlns='http://…'` — with single quotes. Next
served the same import as a file URL, so `url(${staticImageSrc(icon)})`
worked unquoted there; with the quotes inside it is invalid CSS and the
browser drops the declaration (tsri's footer heart). Quote it:
`url("${…}")`. `git grep -n 'url(\${' libs/tenants/<tenant>` finds them.

### 6.24 What a tenant's own `next.config.js` and `pages/api` did

Found porting hauptstadt (2026-12):

- **Build-time `env` constants** (hauptstadt's `HTTP_ONLY_COOKIE: 'true'`)
  are not runtime env: `RUNTIME_ENV` only maps keys `getPublicEnv` serves, so
  the server functions read `undefined`. Give them a vite `define` for the
  SSR build *and* the client environment.
- **An API route that writes a cookie** (`pages/api/cookie.ts`) becomes a
  server route that returns its own `Set-Cookie`; keep it a plain
  `Request -> Response` function so a spec can drive it.
- **`next/font/local` families**: copy the family names and the fallback
  metrics from the Next build's CSS (`@font-face{font-family:X Fallback;…}`),
  and preload every face as `next/font` did.
- **Non-ASCII redirect sources** never matched on Next (it compares the
  percent-encoded path). Matching the raw `url.pathname` keeps them dead;
  check production before "fixing" them.

### 6.25 `proxy.ts` and `next/script` callbacks

- A tenant `proxy.ts` goes into the redirect request middleware in
  `src/start.ts`, ahead of `cacheHeaders`. Keep its headers: Next sent the
  `/:path*` page window on a proxy redirect but none on a `next.config.js`
  one (onlinereports' legacy `*.html` map, 2026-12).
- The `Script` shim drops `onReady`/`onLoad`/`onError` without a word. A
  component that needs them injects the script in an effect
  (`libs/tenants/onlinereports/src/components/revive-script.tsx`).

### 6.26 A tenant with Next i18n (`locales` in `next.config.js`)

TanStack has no locale routing. wepublish-site keeps every URL with the
router's `rewrite` (`src/locale-rewrite.ts`): the input puts `/default` in
front of a page path without `de`/`fr`, the output takes it off again, and
every page route lives below a `src/routes/$locale/` layout whose
`beforeLoad` 404s an unknown locale and hands `locale` to the loaders.
Server routes (`/api/*`, feeds, sitemap) are left out of the rewrite, or
they stop matching. Links must carry the locale the way `next/link` added
it (`localizeHref` in the tenant lib), and the shown page's locale is read
off `resolvedLocation` — `location` already points at the next page while
it loads. Next's redirects matched below every locale prefix, and its
`proxy.ts` (page views without a language → `/de`) is part of
`src/redirects.ts`. Never prerender `/` for such a tenant: nitro serves the
static file and the redirect never runs.

### 6.1 "it worked last time" — master drifted

Run `node tools/tanstack-preflight.mjs` first. On the most recent replay it
caught, in its first run, two components still importing `next/head`
(`libs/tag/website/.../tag.tsx` and
`libs/content/website/.../content-unavailable.tsx`) that would have crashed a
real tag page and the paywall notice. Neither showed up in a route sweep,
because a *nonexistent* slug 404s before the component renders.

**Always parity-check at least one URL whose content actually exists.**

**And check it against an API on master's schema.** A production API
(`api-<tenant>.wepublish.cloud`) usually lags master, so every content query
fails with `GRAPHQL_VALIDATION_FAILED`. The symptoms look like an app bug:
articles and tags render an empty shell, and unknown slugs answer 200 instead
of 404, because there is no `extensions.status === 404` to detect. If
gruppetto's build shows the same failures against its own production API,
the cause is the API, not your port.

### 6.2 `"Readable" is not exported by "__vite-browser-external"`

Server-only code reached the client bundle. The plugin strips the client build
by deleting the **literal** `server: { handlers: {…} }` property from the
`createFileRoute` call — so page routes may come from a factory, but server
routes must spell the block out and call a shared handler:

```ts
export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: ({ request }) =>
        createSitemapFetchHandlers(sitemapConfig, {
          getClient: createSsrClient,
        }).sitemap(request),
    },
  },
});
```

Pass the `request` through: the sitemap handlers read the public site URL off
it (`WEBSITE_URL`, else `x-forwarded-host`/`-proto`, else `host`) exactly as the
Next handler does. `getSiteUrl()` from `tanstack/server` ignores the proxy
headers, always says `https` and keeps a trailing slash on `WEBSITE_URL`.

### 6.3 Pages render with a complete shell but **no content**

`ssrForceFetchDelay` turns cache prioritisation off N ms after the client is
built, *even when `ssrMode` is true*. The Next apps got away with it by building
the client during the render; TanStack builds it at request start, so the timer
always wins. `libs/website/api/src/lib/client.tsx` sets it to `0` on the server.
Do not "simplify" it back.

### 6.4 `Cannot find module './langs/br.json'`

`i18n-iso-countries` does a dynamic `require` at module init. It must stay a
real external and be traced into `.output/server/node_modules`.

**nitro renamed this option.** `config.externals.external` is gone in nitro 3
beta and is **silently ignored**; use `traceDeps: ['i18n-iso-countries*',
'@keyv/redis*']` (`pkg*` = full package trace). Vite's `ssr.external` alone is
not enough, because nitro bundles externals afterwards.

### 6.5 `theme.spacing is not a function` (dev only)

Emotion resolved twice — MUI's styled engine gets the CJS build, the app gets
ESM, so there are two ThemeContexts. `ssr.noExternal` the emotion/MUI set and
spell out `ssr.resolve.conditions`. `resolve.dedupe` does **not** help; it does
not apply to externalised SSR deps.

### 6.6 `No "X" export is defined on the "./y.model" mock`

Vite 8 only. `emitDecoratorMetadata` emits runtime references to decorated
parameter types; vite 7 elided them, vite 8 evaluates them. Any partial
`vi.mock` of a NestJS model module must now list **every** class the service
under test imports — add `X: class {}` stubs. The pre-flight lists the specs in
this repo that are exposed to it.

### 6.7 The codemod reports success and half the tenants still fail

The tenant pages are mostly **re-export shims**
(`export { FourOhFourPage as default } from '…'`), not imports. An
import-only codemod silently misses ~82 files. `split-utils-website-imports.mjs`
matches `(import|export) … from`; keep it that way.

### 6.8 Four files survive a stack split that should not

When reconstructing branches, `git diff --diff-filter=D` **excludes renames**.
`pages/login.tsx` -> `src/routes/login.tsx` is an R, not a D, so the old file
is never deleted. Use `--no-renames`, and always verify the top of the stack
against a snapshot branch — the diff must be empty.

### 6.9 Two `<title>` tags

React 19 hoists metadata but does not deduplicate, and the **first** wins
(`next/head` merged by `key` and the last won). The shell must never render a
default title: either a route's `head()` sets it, or an SEO component does —
never both.

JSON-LD is the exception: React does not hoist an inline `<script>`, so the
`Head` shim drops the SEO components' `ld+json` script and the route's `head()`
emits it instead, read back from the Apollo cache (`tanstack/routes/json-ld.ts`).
The factories do this already; a route with its own loader that renders a page,
article, event or tag needs `head: pageJsonLdHead({ slug })` (or the matching
`*JsonLd` helper) with exactly the loader's variables, or it ships no JSON-LD.

### 6.10 Spurious 307 on first load

A zod `.default()` in `validateSearch` makes TanStack canonicalise the URL and
redirect. Keep `validateSearch` free of defaults; apply them when reading.

### 6.11 A 404 page served with status 200

TanStack derives the SSR status from a thrown `notFound()`, not from which
component rendered. Prefetch the CMS 404 page, then `throw notFound()`.

### 6.12 An authenticated page cached and served to strangers

The single worst class of bug here, and it is silent. A route whose loader
reads the auth cookie — anything using a loader from `tanstack/routes/account.ts`
— dehydrates `Me`/`Invoices` **into the HTML**. The page cache keys on
pathname+search only, so if that path is missing from `CACHE_RULES` it gets the
60s default and one subscriber's data is served to every later visitor, from
Dragonfly *and* the CDN's 7-day SWR window.

`/mitmachen` shipped with exactly this (Next had marked it `no-store`; the port
dropped it). When adding an authenticated route, add the `no-store` rule in the
same commit — and prefer a test that walks the account loaders and asserts each
of their paths resolves to `NO_STORE`, because a hand-maintained path list will
drift again.

### 6.13 `deployed_version` returns the 404 page and the deploy hangs

nitro bakes a **build-time glob** of `.output/public` into the server bundle;
anything copied in afterwards is never served. A post-build
`COPY version .output/public/deployed_version` therefore resolves to the splat
route, and the publish workflow's "Wait for frontend to be deployed" step polls
it 120 times before failing — ~20 minutes, on a pod that is perfectly healthy.
Write the file into `apps/<app>/public/` *before* `nx build`.

(Next survives the same Dockerfile shape because it serves `public/` from disk
at request time.)

### 6.14 Cache headers differ from the Next tenants

Compare with `curl -sI` against a Next tenant (tsri.ch) before changing any
`cache-control`: they must match byte for byte (§5). `stale-while-revalidate`
on `cache-control` also lets a returning visitor's own cache serve week-old
HTML, which Next never did.

### 6.15 Build/runtime odds and ends

- `vite.config.mts`, not `.ts` — the Start plugin is ESM-only and a `.ts`
  config in a CJS package gets `require`d.
- `NODE_OPTIONS=--max-old-space-size=8192` or nitro OOMs on this workspace.
- Emotion cache **per render** on the server, or request two ships no styles.
- SVG imports are URL strings under Vite, objects under Next (`markUrl.src`).
- Stale `dist/` inside the project gets linted; keep it in `.gitignore` *and*
  the eslint ignores.
- `cacheDir` must not be `node_modules/.vite/<project>`: `vitest.shared.ts`
  keeps the project's Vitest cache there, and `nx test <app>` rewrites it under
  a running dev server, whose pre-bundled deps then fail to import. reflekt
  uses `node_modules/.vite/<project>-dev`; the other tenants still collide.

---

### 6.16 `Cannot find module 'react'` in the container, green build locally

The single most expensive trap so far, because **a local build cannot see it.**

Vite externalises `react` for the SSR environment. Rolldown inlines any CJS
dependency it cannot externalise safely and emits a literal `__require("react")`
inside it; nitro's second pass resolves `import`s but cannot rewrite an
already-emitted `__require`. `.output` ships without a `node_modules`, so every
render of a route reaching that module dies — while `nx build` exits 0.
Upstream closed this as working-as-intended:
[rolldown#10643](https://github.com/rolldown/rolldown/issues/10643).

Two modules in this graph do it: `react-transition-group/cjs/TransitionGroupContext.js`
(MUI hardcodes that CJS path) and `use-sync-external-store/shim` (via `swr` and
`@tanstack/react-store`). `use-sync-external-store/shim/with-selector` would be
a third if anything pulled it in. The fix is `resolve.alias` onto their ESM
equivalents — `react` itself has `useSyncExternalStore` since 18.

**Both obvious alternatives are worse, and both look like they work:**

- `react`/`react-dom` in `ssr.noExternal` removes the require, then gives
  react-dom/server a second copy of React. Every render dies on
  `Cannot read properties of null (reading 'useState')`.
- `react*` in the nitro `traceDeps` removes the error entirely and degrades SSR
  to an empty shell that still returns **200**.

**Why your machine will not reproduce it.** It only happens when the CJS
package is not reachable from the *root* `node_modules`. A workspace carrying
hoisted leftovers from the npm era resolves those packages to their ESM builds
and is permanently clean; CI's `pnpm install --frozen-lockfile` is not. Check
with `ls node_modules/react-transition-group node_modules/use-sync-external-store`
— if those exist, your tree is lying to you.

To reproduce a CI build, never trust the working tree:

```sh
git archive --format=tar -o /tmp/src.tar HEAD
mkdir /tmp/clean && tar xf /tmp/src.tar -C /tmp/clean && cd /tmp/clean
pnpm install --frozen-lockfile && pnpm exec prisma generate
pnpm exec nx build <app> --skip-nx-cache
node docker/check-nitro-output.js dist/apps/<app>/.output
```

Installing reuses the pnpm store, so this costs minutes, not a full download.
Then **boot the output and curl a route** — the guard catches an unresolvable
require, but only a real render catches a null dispatcher or an empty shell:

```sh
cd dist/apps/<app>/.output && PORT=4299 API_URL=<api> node server/index.mjs
curl -s http://localhost:4299/login | wc -c   # a shell is ~2 KB, a page ~90 KB
```

`docker/check-nitro-output.js` runs in the `build-website-tanstack` stage and
fails the image build on any runtime `require()` that is neither bundled,
traced, nor a node builtin. The same class of bug hid
`@sentry/server-runtime-injection`, a static import of `@sentry/node` that
nitro did not trace — add it to `traceDeps`.

---

## 7. Deployment

`Dockerfile` has `build-website-tanstack` / `website-tanstack-setup` /
`website-tanstack`, mirroring the Next trio but copying nitro's self-contained
`.output` instead of `.next/standalone`, with `startup-config.json` pointing at
`.output/server/index.mjs` so `map-secrets.js restore --start` is unchanged.

`on-demand-publish-docker-image-website.yml` picks the target by testing for
`apps/<project>/vite.config.mts`, so no caller workflow changes and the next
tenant switches automatically.

Two traps:

- The workflow puts **Next-only flags** in `NX_NEXT_PROJECT_BUILD_OPTIONS`
  (`--experimental-build-mode compile`) — but only when `prerender` is false.
  Review passes `prerender: true`, so **review deploys fine while staging and
  master-push would break**. The TanStack stage does not forward that variable.
- `/api/health` is a hard contract: the helm chart probes it for liveness,
  readiness *and* startup. `deployed_version` must stay served at the site root.

---

## 6b. The session on render one

`SessionProvider` seeds its state from `pageProps.sessionToken` and only reads
the cookie afterwards, in an effect. Next filled that prop from the page's
`getInitialProps`; here `useRouteSessionToken` reads it off the matched
routes, because the authenticated loaders in
`libs/utils/website/src/tanstack/routes/account.ts` already return it.

Do not drop it and rely on the cookie effect alone. A first render that is
logged out when the reader is not is a bug in its own right, not a frame of
latency — `/mitmachen` starts `useQuery(ChallengeDocument, {skip: hasUser})`
on render one and skips it on render two, which leaves Apollo at
`loading: true` forever and permanently disables the subscribe button. It only
shows on a direct entry; a client-side navigation already has the session.

Routes that do not authenticate still get `null`, so their HTML stays user
agnostic and CDN cacheable.

---

## 6c. The React Compiler

`apps/gruppetto` compiles, like `apps/editor`:
`['babel-plugin-react-compiler', { target: '19' }]` ahead of
`@emotion/babel-plugin` in `vite.config.mts` — ahead, because the compiler
reads the JSX that emotion's plugin would otherwise have rewritten into calls.

Its lint rules come with it. `eslint.config.mjs` uses nx's **`flat/react`**,
not `flat/react-typescript`: only the former registers `react-hooks`,
`jsx-a11y`, `react` and `import`. The typescript variant registers no plugins
at all, which is how this app ended up with no React or a11y lint when
`eslint-config-next/core-web-vitals` left with Next. Do not reach for the Next
config to get them back — 44 of its rules are `@next/next/*` and assume
`next/image`, `next/head` and a pages directory.

`reactCompilerRules('error')` from the root config then switches on the
compiler's own diagnostics, the same way the editor projects do. The first run
found one real defect: `routes/login.tsx` wrote a ref, set cookies and
navigated *during render*, so a double render consumed the intended route
twice. Both now live in effects.

---

## 7b. Sentry

`@sentry/tanstackstart-react` — not `@sentry/node` + `@sentry/react`. It
resolves to one or the other through its exports map and adds the Start-aware
pieces on top, so both sides configure the *same* client.

Four places, and the order of each matters:

- `src/instrument.server.ts` → built separately by
  `vite.instrument.config.mts` into `.output/server/instrument.server.mjs` and
  loaded through `node --import`. `Sentry.init` has to run before the server
  bundle is evaluated or auto-instrumentation attaches to nothing.
- `src/server.ts` wraps the entry in `wrapFetchWithSentry`, **outside**
  `withPageCache`: it opens the request span and writes the `sentry-trace`
  meta tags, both of which are per-request and must not be stored with a
  cached page.
- `src/start.ts` puts `sentryGlobalRequestMiddleware` /
  `sentryGlobalFunctionMiddleware` first in their arrays — behind
  `createIsomorphicFn`, because a top-level import of the SDK from this file
  lands all of `@sentry/react` in the browser entry chunk (+457 KB raw /
  +152 KB gzip, measured).
- `vite.config.mts` runs `sentryTanstackStart` last, for source map upload and
  the route-pattern table that names request spans `GET /a/$slug` rather than
  one bucket per article. `autoInstrumentMiddleware: false`, for the same
  bundle reason — it injects an SDK import into `start.ts` in both
  environments. `@sentry/tanstackstart-react` must therefore stay *out* of
  `ssr.external` — the plugin can only substitute the table into a module it
  bundles — while still being listed in nitro's `traceDeps`, because the
  `--import` preload is a separate build that resolves it at runtime.

The build prints a warning that `@redis/client` is external and "needs to be
bundled for Sentry instrumentation to work". It is a false positive here — the
`--import` preload is exactly the runtime instrumentation the message points at
as the alternative.

---

## 8. Known gaps

- **`website-shell` on a bespoke route.** The shared factories already return
  `{shell}` (`homePageRoute`, `pageBySlugRoute`), and `app.tsx` reads it with
  one `useWebsiteShell()` call, so the per-page wiring every Next tenant
  repeats is gone. A route that composes its own loader still has to return
  `shell` itself — `routes/mitmachen.tsx` is the one such case — and forgetting
  it silently ignores the CMS `hideHeader`/`hideFooter` flags.
  `routes/content.spec.tsx` guards the shared factories against the same slip;
  nothing can guard a route that has not been written yet.
- **The image is unverified locally.** `dhi.io/node` needs auth; CI overrides
  those ARGs. Validate with public bases:
  `podman build --target website-tanstack --build-arg BUILD_IMAGE=node:22 …`
