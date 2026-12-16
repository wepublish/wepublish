---
paths:
  - "apps/collab/**"
  - "libs/collaboration/**"
  - "libs/form/editor/src/lib/collab/**"
---

# Gotchas — collab server and collaborative forms

Load-bearing constraints that only matter when working on live form collaboration. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ The collab websocket server: `configureApp`, lockstep versions, unawaited `handleConnection`

`apps/collab` relays the editors' sealed frames through `@nestjs/websockets` +
`@nestjs/platform-ws` on the node:http adapter; the gateway lives in
`libs/collaboration/api`.

- **Every Nest app or spec that loads the gateway must call `configureApp`**
  ([bootstrap.ts](../../apps/collab/src/bootstrap.ts)) before `init`/`listen`.
  Without `useWebSocketAdapter(new WsAdapter(...))`, Nest's socket module
  lazy-loads `@nestjs/platform-socket.io`, which is not installed, and boot
  fails. `messageParser: () => undefined` stops the adapter from JSON-parsing
  the binary frames.
- **`@nestjs/websockets` and `@nestjs/platform-ws` are pinned exactly to the
  `@nestjs/core` version** in the catalog. websockets imports
  `@nestjs/core/internal`, so bumping core alone breaks the gateway at boot.
- **`handleConnection` is not awaited** (`web-sockets-controller.js` calls
  `connection.next(args)` without waiting), so a `message` listener attached
  after an `await` (the ticket check) misses the client's first sync
  frame. Attach listeners synchronously and buffer until auth resolves. With a
  global request-scoped enhancer, the connect and disconnect hooks also run on
  fresh gateway instances, so per-connection state belongs in the singleton
  rooms service and cleanup in `client.on('close')`, never in gateway fields.
- **`ws` accepts 100 MiB frames by default.** The gateway sets `maxPayload`
  to `COLLAB_FRAME_BYTES` (512 KiB); do not drop it. The editor stops working
  together (reported as 4413) before it would send a larger frame, because a
  1009 close would only make it reconnect and send it again.
- **The server holds no documents, only buffers.** A connection may send 100
  frames (4429) and 2 MiB (1013) a second; a receiver whose send buffer passes
  1 MiB is closed with 1013 instead of buffered for; at most 100 sockets wait
  for admission (more are terminated, invariant test: under 64 MiB).
- **Only one collab pod per environment.** Rooms are in memory (keyed
  `<tenant>/<room>`); see [infrastructure.md](infrastructure.md).
- **Bad paths and unknown tenants are accepted, then closed with 4404**, and
  cut off a second later if the client does not answer the close
  (`closeTimeout`; unmatched paths are paused and terminated by the adapter).
  The editor (`websocketTransport`, `collabOnline.ts`) only stops retrying on
  4400–4499; an HTTP refusal or
  `socket.destroy()` at upgrade reaches the browser as 1006 and loops forever.
  That covers unmatched paths (`/v1/collab` from a tenantless `COLLAB_URL`),
  non-slug tenants (no fetch: the slug is the SSRF guard) and tenants whose
  JWKS 404s or does not resolve. A refused ticket closes with 4404 as well, so
  a probe cannot tell a forged ticket from an unknown tenant. An editor still
  speaking the old protocol (`wepublish-collab`) is let through the handshake
  and closed with 4404 the same way. Stock `WsAdapter`
  matches paths exactly, so `/:tenant/v1/collab` needs `CollabWsAdapter`.
- **Per-tenant caps close with 1013, not 4429.** Tenant room, connection and
  admission caps free up over time, so the client must retry; 4429 is terminal
  and stays for the per-user and per-room limits.
- **Failed admissions are limited per client address** (30 a minute, then 1013
  without checking the ticket; a 1011 or 4000 does not count). The address is
  the *last* `X-Forwarded-For` entry (the earlier ones come from the client),
  else the socket; `cf-connecting-ip` replaces it only when that hop is in
  Cloudflare's published ranges (update them in `collab.gateway.ts` when
  Cloudflare changes them). Only 10,000 addresses are tracked per minute; the
  rest share one counter.
  Count before the `readyState` check, or a client that hangs up early is
  never counted. `fetch` uses `redirect: 'error'`: a redirect from an API
  would otherwise send the key lookup anywhere. A failed key lookup (1011) is
  remembered for 15 s, so a down API is not asked once per socket.

Pinned by `apps/collab/src/bootstrap.spec.ts` (a real WsAdapter app on port 0).
The version lockstep is unguarded.

---

### ⚠️ Collab admits two-minute tickets, never session tokens

The editor gets a ticket from `createCollabTicket(room)` (`libs/session/api`,
needs the room's write permission) and sends it as the second
`Sec-WebSocket-Protocol`; collab verifies it against the tenant's JWKS, so a
breached collab server holds nothing that works against an API.

- **A ticket names its tenant** (`tenant` claim); another tenant's path closes
  it with 4404. Each tenant still signs with its own key
  (`${app_name}-jwt-keys-${env}`): with a shared key, one tenant's API could
  sign tickets for the other. Deploy every API with `APP_NAME` before collab,
  or tickets without the claim are refused.
- **`aud: collab` keeps a ticket from being an API login:** `verifyJWT` wants
  the website audience, `verifyScopedJWT` a scope. Pinned by
  `collab-ticket.resolver.spec.ts`.
- **A socket lives until its ticket's `exp`, never past `iat` + 5 min**, then
  closes with 4000 (`COLLAB_TICKET_EXPIRED`); the transport then fetches a
  ticket and reconnects.
  Every 60 s it sends a fresh ticket in band (message type 4,
  `COLLAB_TICKET_MESSAGE`, through the frame budget); a ticket for another
  user or room closes with 4401. Revoking a session therefore ends collab
  access within two minutes.

Pinned by `collab.gateway.spec.ts`, `collab-auth.service.spec.ts` and
`websocket-transport.spec.ts`.

---

### ⚠️ Forms with secrets, money, access or other people's data stay out of collab

Everyone in a room writes into the saver's form, and the API judges a save by
the saver's rights (`PermissionCeiling`, `apiTokenId`). So users, roles,
external apps, peers, payment, AI, analytics, challenge and tracking settings,
the settings page, website analytics and ads, subscriptions, user consents
and comments pass `collab: false` with explicit `writePermissions` and are not
in `CollabResources`; an engagement rule's `stages` (with their `html` and `embedUrl`) are `secret: true`. Do not
put one back without asking. Pinned by `collab-resources.spec.ts`.

---

### ⚠️ Who changed a field lives in the room's doc, and the audit log only trusts it as advice

Each client writes its own local changes into the doc's `changedBy` (path →
user id) and `contributors` (id → name) maps (`attribution.ts`); seeds and
remote updates are not local and never count. `bindDraft.saved()` clears both
for every peer. On save the editor sends the other contributors' ids in
`x-wep-co-editors` (`withCoEditors`, mutations only); the audit interceptor
keeps at most 50 valid UUIDs from user sessions and stores their emails in
`AuditLog.coEditors`. Any room member can write those maps, so the list is
what the editor reported, not proof. Pinned by `attribution.spec.ts` and
`audit-log.interceptor.spec.ts`.

---

### ⚠️ Collab rooms are end-to-end encrypted; the server is a blind relay

The editors of a room exchange Y.js sync and presence peer to peer
([room-relay.ts](../../libs/form/editor/src/lib/collab/room-relay.ts)): the
server only announces who joined or left (`CollabFromServer`) and forwards
sealed frames to everyone or to one peer. Frames are AES-GCM with the room
key from `collabRoomKey(room)` (HKDF of the tenant's `JWT_PRIVATE_KEY` over
`<tenant>/<room>`, same checks as the ticket) and the sender's user id as
associated data, so a breached server can neither read nor change a frame nor
pass it off as someone else's. It can still drop, delay or replay old frames,
and sees who is in which room.

- **Each browser checks what peers send**, as the server used to: `user` is
  the identity the server names for that peer (a peer without string `id` and
  `name` is ignored, the name cut to 200 characters, an `image` kept only as an
  http(s) URL), at most four client ids per
  peer and never another's or our own, `focus` at most 200 characters, and the
  cursor sanitizer ([collab-cursor.ts](../../libs/form/editor/src/lib/collab/collab-cursor.ts)).
  Since Yjs 13.6 a cursor inside a nested text carries both `type` and
  `item`; requiring exactly one dropped nearly every remote cursor. Build
  test cursors with `Y.createRelativePositionFromTypeIndex`.
- **A newcomer is synced** at once in an empty room, else on the first peer's
  answer or after 3 s (`SYNC_TIMEOUT`); late answers still merge.
- **Own presence starts at clock 1.** y-protocols ignores clock 0 from a
  client it does not know, so an editor who had not focused a field stayed
  invisible for 15 s.
- **Rotating `JWT_PRIVATE_KEY` splits the rooms open at that moment**; the
  editors reconnect into new keys only when they reload. Bump
  `COLLAB_PROTOCOL` whenever the frame format changes.

Pinned by `room-relay.spec.ts`, `room-cipher.spec.ts`,
`collab-ticket.resolver.spec.ts` and `collab.gateway.spec.ts` («connects editor
transports, which sync through the server without it reading anything»).

---

### ⚠️ Collab seed clientIDs are content hashes

[seed.ts](../../libs/form/editor/src/lib/collab/seed.ts) writes each shared
leaf from a temp doc whose clientID is a SHA-256 of the path plus the encoded
update. Two peers seeding the same value produce identical structs, so the
merge is a no-op; a fixed or random clientID either duplicates the text
("KonzertKonzert") or puts different content under the same (client, clock),
which corrupts the doc. The `base` map holds only a fingerprint of the seeded
value, never a copy. The relay sends only the local presence, at most every
50 ms: re-sending remote changes, as y-websocket did, trips the 100 frames/s
limit with tiptap selection updates.

**Load-bearing:** `contentClientID` and the presence throttle. Pinned by
`seed.spec.ts` and `room-relay.spec.ts`.

---

### ⚠️ The online room is one socket per editor tab, without Y.js

`?room=online` goes to `CollabOnline`, not `CollabRooms`: one entry per person
(tabs merged), changes sent to the whole tenant as one frame every 5 s, a
person reported gone 5 min after the last tab closed. Limits: 1000 sockets per
tenant (1013), 20 per user (4429), 10 frames/s. The sidebar
(`collabOnline.ts`, `CollabStatus`) reports `[5][area][active]` at most every
10 s and closes after 60 s hidden; the area is the navbar label key from
`apps/editor/src/app/onlineArea.ts`, never a record. Sending per change, or
more than area and activity, makes the load grow with the square of the
people online. Pinned by `collab-online.service.spec.ts` (1000-socket case)
and `collabStatus.spec.tsx`.
