---
paths:
  - "apps/collab/**"
  - "libs/collaboration/**"
  - "libs/form/editor/src/lib/collab/**"
---

# Gotchas — collab server and collaborative forms

Load-bearing constraints that only matter when working on live form collaboration. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ The collab websocket server: `configureApp`, lockstep versions, unawaited `handleConnection`

`apps/collab` serves Y.js rooms through `@nestjs/websockets` +
`@nestjs/platform-ws` on the node:http adapter; the gateway lives in
`libs/collaboration/api`.

- **Every Nest app or spec that loads the gateway must call `configureApp`**
  ([bootstrap.ts](../../apps/collab/src/bootstrap.ts)) before `init`/`listen`.
  Without `useWebSocketAdapter(new WsAdapter(...))`, Nest's socket module
  lazy-loads `@nestjs/platform-socket.io`, which is not installed, and boot
  fails. `messageParser: () => undefined` stops the adapter from JSON-parsing
  the binary Y.js frames.
- **`@nestjs/websockets` and `@nestjs/platform-ws` are pinned exactly to the
  `@nestjs/core` version** in the catalog. websockets imports
  `@nestjs/core/internal`, so bumping core alone breaks the gateway at boot.
- **`handleConnection` is not awaited** (`web-sockets-controller.js` calls
  `connection.next(args)` without waiting), so a `message` listener attached
  after an `await` (the auth call to the API) misses the client's first sync
  frame. Attach listeners synchronously and buffer until auth resolves. With a
  global request-scoped enhancer, the connect and disconnect hooks also run on
  fresh gateway instances, so per-connection state belongs in the singleton
  rooms service and cleanup in `client.on('close')`, never in gateway fields.
- **`ws` accepts 100 MiB frames by default.** The gateway sets `maxPayload`;
  do not drop it, and keep it above `CollabLimits.documentBytes`. A frame over
  `maxPayload` closes with 1009, which y-websocket retries forever, while an
  oversized document must reach the room's terminal 4413.
- **Only one collab pod per environment.** Rooms are in memory (keyed
  `<tenant>/<room>`); see [infrastructure.md](infrastructure.md).
- **Bad paths and unknown tenants are accepted, then closed with 4404.**
  y-websocket only stops retrying on 4400–4499; an HTTP refusal or
  `socket.destroy()` at upgrade reaches the browser as 1006 and loops forever.
  That covers unmatched paths (`/v1/collab` from a tenantless `COLLAB_URL`),
  non-slug tenants (no fetch: the slug is the SSRF guard) and tenants whose API
  404s or does not resolve, at admission only: the 60 s recheck ignores a 404
  or unknown host like a 1011, or a DNS blip would end every live session of
  the tenant for good. Stock `WsAdapter` matches paths exactly, so
  `/:tenant/v1/collab` needs `CollabWsAdapter`.
- **Per-tenant caps close with 1013, not 4429.** Tenant room, connection and
  admission caps free up over time, so the client must retry; 4429 is terminal
  and stays for the per-user and per-room limits.

Pinned by `apps/collab/src/bootstrap.spec.ts` (a real WsAdapter app on port 0).
The version lockstep is unguarded.

---

### ⚠️ Yjs relative positions carry both `type` and `item`

Since Yjs 13.6 a cursor anchored inside a nested text serialises as
`{type, tname: null, item, assoc}`, with both ids set. Only a position at the
very edge of a type has `item: null`. The server's cursor sanitizer
([collab-cursor.ts](../../libs/collaboration/api/src/lib/collab-cursor.ts))
must accept both; requiring exactly one dropped every remote cursor except at
the start of a tiptap paragraph or the end of a text input. Build test cursors
with `Y.createRelativePositionFromTypeIndex`, not by hand.

Pinned by `collab-rooms.service.spec.ts` («forwards cursors Yjs anchors inside
a nested text»).

---

### ⚠️ Collab seed clientIDs are content hashes, and y-websocket's awareness handler is replaced

[seed.ts](../../libs/form/editor/src/lib/collab/seed.ts) writes each shared
leaf from a temp doc whose clientID is a SHA-256 of the path plus the encoded
update. Two peers seeding the same value produce identical structs, so the
merge is a no-op; a fixed or random clientID either duplicates the text
("KonzertKonzert") or puts different content under the same (client, clock),
which corrupts the doc. The `base` map holds only a fingerprint of the seeded
value, never a copy. [websocket-transport.ts](../../libs/form/editor/src/lib/collab/websocket-transport.ts)
removes `provider._awarenessUpdateHandler`, because y-websocket re-sends every
remote awareness change too; with tiptap selection updates that echo trips the
server's 100 frames/s limit and the socket is closed.

**Load-bearing:** `contentClientID` and the replaced awareness handler. Pinned
by `seed.spec.ts` and `websocket-transport.spec.ts`.
