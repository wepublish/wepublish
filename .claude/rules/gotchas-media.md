---
paths:
  - "apps/media/**"
  - "libs/media/**"
---

# Gotchas — media server

Load-bearing constraints that only matter when working on the media server. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ The R2 client must bound its sockets

Every tenant's `S3Disk`s in [`media-tenants.ts`](../../libs/media/api/src/lib/tenants/media-tenants.ts) get
the one `fetch: createStorageFetch()`
([`storage-fetch.ts`](../../libs/media/api/src/lib/storage/storage-fetch.ts)):
undici's `fetch` over an `Agent` with `connections: 50` per origin and a 30 s
`headersTimeout`/`bodyTimeout` (undici's default is 300 s, so one stalled R2
response held a capped socket for five minutes). Connects time out after 10 s,
idle keep-alive after 4 s (undici defaults).

The dispatcher is composed to send every `HEAD` with `reset: false`. undici
closes the socket after each HEAD by default (`client-h1.js`, "interop with
misbehaving servers" that send a body), and `exists()`/`stat()` are HEADs on
every cache miss, so each one cost a new TLS connection to R2.

The cap only helps if every R2 body is read to the end. `MediaService` never
streams an R2 body into anything: it reads it with `getBuffer()` first. Two ways
this went wrong:
- `.pipe()` into sharp left the source with no `'error'` listener, so a body that
  broke off (reset, `bodyTimeout`) was an uncaught exception that killed the pod.
  sharp buffers the whole input anyway, so streaming saved nothing.
- Copying a document by passing the GET body to `put()` held the GET socket,
  paused, while the PUT waited for one from the same pool. undici's `bodyTimeout`
  never fires on a paused body, so 50 of those deadlock the pool for good.

The signature is validated before the download, and image transforms and PDF
renders run at most `MAX_CONCURRENT_TRANSFORMS` (4) at a time. Each one holds
its original in memory, and sharp's work shares libuv's thread pool with the
`dns.lookup` behind every R2 connect, so the media image sets
`UV_THREADPOOL_SIZE=16`.

**What failed.** The media pod periodically lost IPv4 connectivity to Cloudflare
R2 (`*.eu.r2.cloudflarestorage.com`); its last log line was a burst of
`AggregateError [ETIMEDOUT]` — every IPv4 address `ETIMEDOUT`, every IPv6
`ENETUNREACH`. With no socket cap, each image/document request opened another
connect that hung and piled up until the pod stopped answering `/health`:
readiness dropped it (a **502** from the OpenShift route, which the API's
`/health` reports as `media-server: down`) and liveness killed it (**exit 137**).
`tsri` restarted 15× in 13d, `bajour` 18× in 29d (verified 2026-10-20, still on
the minio client, whose default agent had no connect timeout either).

**The trigger is egress, not the app.** Every media pod egresses through one NAT
IP (`116.202.165.28`, FRA/DE — `cloudflare.com/cdn-cgi/trace` returns it from
three pods across two nodes), so ~30 media instances share one source IP to R2
and the busiest are the canaries. The cap is defence-in-depth so a storage blip
queues requests instead of killing the pod. The shared-egress bottleneck lives
outside this repo, and nothing here guards it.

**Why the cap, not just timeouts.** Node's global `fetch` dispatcher opens a
socket per concurrent request, without limit. A connect timeout bounds how long
each hung socket lives, not how many there are — that scales with traffic (×3
with `S3Disk`'s retries). Only the cap bounds it regardless of load.

**Forcing `family: 4` is not needed.** It looks like the fix for the
`ENETUNREACH` noise but changes nothing in an outage: the IPv6 attempts fail in
~0 ms, Happy Eyeballs abandons every address but the last after 250 ms, and the
last one hangs until the connect timeout either way (measured on Node 22.16).

**Load-bearing:** `fetch: createStorageFetch()` sits in the options _shared_ by
all disks of all tenants — one dispatcher, so the cap covers the whole R2 origin (a fetch per
disk or tenant would multiply it). The shared server has one cap for every tenant;
raise `DEFAULT_MAX_CONNECTIONS` if tenants queue behind each other. `fetch` and `Agent` must both come from the `undici`
package: Node 22 bundles undici 6, and a v7 dispatcher is not guaranteed to work
with the global `fetch`. The `as unknown as typeof globalThis.fetch` cast is
only there because undici's types and `@types/node`'s don't line up.

Pinned by `storage-fetch.spec.ts`, which checks the cap and the timeouts through
the real `fetch` against a local server. The wiring in `media-tenants.ts` is not tested.

---

### ⚠️ R2 deletes every transformed object after 30 days

A lifecycle rule on each `*-transformed` bucket (`storage.tf` in
application-configuration: 30 days in production, 7 in staging) deletes every
object by upload age. Image variants survive it: their link lives exactly as
long as the object (`TRANSFORMED_IMAGE_TTL`, see the link-cache entry below)
and a variant past that age is transformed again. Nothing else does yet:
document/video/audio copies and thumbnails are served from a 3-day link and
404 once the bucket has deleted them, and `saveVideoPoster` stores posters
_only_ in the transformed bucket, so they expire for good. The constant is
30 days everywhere, so staging images break after its 7-day rule. A final R2
404 looks like an R2 outage (reflekt, 2026-11); it is this rule.

### ⚠️ The media server shares its link cache, but never its misses

`apps/media` imports `DragonflyModule.forRoot()`, `KvCacheModule.forRoot()`
(no Prisma codec) and `MediaLinkCacheModule`; it runs no website or release
code. `libs/media/api` and `apps/media` are tagged `scope:runtime-shared` and
may not import `scope:api-only` libs (`website-revalidation`,
`public-content-cache`); `check-runtime-deps.js` still guards the image
against Apollo and Prisma. The profiles behind
[`LinkCache`](../../libs/media/api/src/lib/link-cache/link-cache.ts), each
shared one kept locally for 2 s:
- `media:links` (`val:media:links:<sha>`): objects that exist. Shared, across
  releases. Documents, video and audio: 3 days, written by the controller.
  Image variants: written by `MediaService` when it transforms, and live
  exactly as long as the transformed object: 30 days from its
  `lastModified` (`TRANSFORMED_IMAGE_TTL`, the transformation bucket's
  lifecycle rule; change both together). A link that outlived its object
  redirected to a deleted file and never triggered a new transform. An
  object past 30 days the bucket has not deleted yet is transformed again.
- `media:rejected-variants` (`val:<release>:media:rejected-variants:<sha>`):
  variants the guard rejects (400), 1 h, per release since a deploy can change
  the guard's limits. Only signed requests get that far.
- `media:missing-links`: objects that don't exist. 4 h and **local only**.
- `media:generations` (`val:media:generations:<sha>`): written only by the
  authenticated image/document `DELETE`, as long as the longest link (30
  days); any shorter and a forgotten link comes back. Every link key hashes
  `[id, generation, variant]`, so a delete orphans all variants of that id on
  every replica within 2 s (each replica re-reads an id's generation at most
  every 2 s, remembered in the local `media:generation-checks`). Every id is
  prefixed with its tenant (`LinkCache.forTenant`), so tenants never share a
  link or a generation. Variants
  cannot be deleted one by one: their keys are hashes and `SCAN` is denied.

**Load-bearing:** anyone can request random image or document ids without a
signature, and production Dragonfly never evicts and is shared by every
medium. Sharing misses would let one medium's media server fill it for all of
them, and so would keys as long as the request line. That is why misses stay
local and every key is a sha256. While Dragonfly is unreachable every value,
misses included, is kept for at most 30 s, so the media server goes back to R2
more often for the length of the outage.
A Dragonfly misconfiguration crash-loops the media pod, as it does the API's,
so the media image ships `/wepublish/ca.crt` for `NODE_EXTRA_CA_CERTS`.

---

### ⚠️ Uploaded website fonts need CORS on the public bucket

A website font is a document (`font/woff2|woff|ttf|otf`) whose URL the
media server redirects to `S3_PUBLIC_HOST`. Browsers load `@font-face`
cross-origin only with an `Access-Control-Allow-Origin` header on that final
response, unlike images. Local MinIO sends it by default; the R2 transformed
buckets get `GET`/`HEAD` from `*` via `cloudflare_r2_bucket_cors` in
`application-configuration` (`terraform/modules/wepublish_app/storage.tf`).
Without it the site silently falls back to the next font in the stack.
Verified on `is-tsri.wepublish.cloud` (2026-12-16).
