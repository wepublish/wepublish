# MCP endpoint `/mcp`

The API can serve the [Model Context Protocol](https://modelcontextprotocol.io)
(revision 2026-07-28, also the 2025 revisions) at `/mcp`, so an AI client such
as Open WebUI can read, and if allowed change, an instance's data **as the
person who signed in**. It is on by default; `MCP_DISABLED=true` switches it
off. How far a connection goes is decided per client and per person, with
reading only as the default of both: see [Access levels](#access-levels).

- Code: `libs/mcp/api` (server, OAuth, GraphQL guard), editor pages in
  `apps/editor/src/app/routes/mcpClients` and `apps/editor/src/app/mcpConsent.tsx`.
- Transport: Streamable HTTP, stateless (`@modelcontextprotocol/server`), so any
  replica answers any request; no sticky sessions.
- Authorization: an OAuth 2.1 server (`oidc-provider`) mounted under `/oauth`
  that exists only for `/mcp`.

## Access levels

| Level (`McpAccess`) | Scopes | What it may do |
| --- | --- | --- |
| `read` | `mcp:read` | Queries. The denylist applies. |
| `write` | `+ mcp:write` | Mutations too. The denylist applies. |
| `dangerous` | `+ mcp:dangerous` | Everything the person may do in GraphQL; the denylist does not apply. |

**`write` is not a safe mode.** The denylist blocks only the most dangerous
operations. What is left can still delete content and users, send mails or
change invoices, and a text the AI reads (a comment, an article) can talk it
into doing so.

**`dangerous` can outlive the connection**: API keys, users and sessions
created through it keep working after the client was revoked.

Three limits apply, the lowest wins:

1. The instance: `MCP_WRITE_ENABLED=false` leaves only `read`.
2. The client: an admin sets `maxAccess` when creating it (default `read`). It
   cannot be changed later; create a new client instead.
3. The person: the consent page offers the levels up to that limit which the
   client asked for, `read` chosen. The person has to accept the risks of the
   level before *Allow* works. This is asked on every new connection; to change
   the level, connect again.

## Tools

| Tool | Annotations | What it does |
| --- | --- | --- |
| `get_schema` | `readOnlyHint: true` | Query fields; with `types`, their details. Mutations only for a connection with `mcp:write`. No subscriptions, and denied fields only with `mcp:dangerous`. |
| `graphql_query` | `readOnlyHint: true` | Runs exactly one `query`. Mutations, subscriptions and documents with several operations are refused before execution. |
| `graphql_mutate` | `readOnlyHint: false`, `destructiveHint: true` | Only while writing is not switched off **and** with the `mcp:write` scope. Runs exactly one `mutation`. Each call is written to the audit log (user, operation name, time, success; never the payload). |

**Audit log.** A mutation through `/mcp` leaves two entries: the usual one of
the mutation itself (e.g. `updateArticle`, with its record), and
`mcp:<operation name>` with entity `mcp`. Both carry the person, the session
`mcp:<grant>` and the client's name in `tokenName`; the editor shows them as
«<person> via MCP «<client>»». Reads are not logged, as in the editor.

The tools never touch Prisma. They run GraphQL in-process against the API's
own schema with the user's session, so the editor's permission checks apply
unchanged, and the user's permissions are loaded fresh on every request.
Limits: depth, complexity, timeout and response size (a cut answer says so).

**Denylist** (`libs/mcp/api/src/lib/graphql/denylist.ts`, lifted by
`mcp:dangerous`): creating and changing users and roles, email changes, sessions and
tokens, login codes and links, collaboration room keys and tickets, API/peering/app keys, 2FA secrets, password hashes, impersonation,
payment and third-party credentials (Mailchimp, Payrexx, Bexio, Stripe, …),
and the MCP client and consent operations themselves. Denied types and fields
are removed from the schema that `get_schema`, queries and mutations are
checked against. A new field whose name looks like a credential, or a new
operation that answers with a bare `String`, fails `schema-filter.spec.ts`
until it is listed or explained.

## Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `MCP_DISABLED` | `false` | Set to `true`, the MCP module is not loaded: `/mcp`, `/oauth/*` and the metadata do not exist. Any value but `false` or empty counts as `true`. |
| `MCP_WRITE_ENABLED` | `true` | Whether connections on this instance may get more than `mcp:read`. Any value but `true` or empty switches writing off: `graphql_mutate` is missing, the execution layer refuses mutations, and `mcp:write` and `mcp:dangerous` are never granted and no longer count for existing connections. |
| `HOST_URL` | — (without it MCP stays off) | Public URL of the API. Issuer is `HOST_URL/oauth`, resource (token audience) is `HOST_URL/mcp`. |
| `EDITOR_URL` | — (without it MCP stays off) | Public URL of the editor; sign-in and consent happen at `EDITOR_URL/login/mcp/<id>`. |
| `APP_SECRET_KEY` | — (required, ≥ 16 chars) | Derives the OAuth cookie keys and the credential stamp (HKDF). |
| `MCP_ACCESS_TOKEN_TTL_SECONDS` | `3600` | Access token lifetime. |
| `MCP_REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh token **and** connection lifetime: after it the user signs in again, however often the token was refreshed. |
| `MCP_MAX_DEPTH` | `10` | Maximum query depth. |
| `MCP_MAX_COMPLEXITY` | `1000` | Maximum query complexity. |
| `MCP_TIMEOUT_MS` | `15000` | Timeout per GraphQL operation. |
| `MCP_MAX_RESPONSE_BYTES` | `100000` | Longer answers are cut, with a hint to ask for less. |
| `MCP_RATE_LIMIT_PER_MINUTE` | `120` | Requests to `/mcp` per user and minute. Also how many bad tokens one IP may send per minute before it gets `429`. |
| `MCP_OAUTH_RATE_LIMIT_PER_MINUTE` | `30` | Requests to `/oauth/*` per IP and minute, without the token endpoints. |
| `MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE` | `600` | Requests to `/oauth/token` and `/oauth/token/revocation` per IP and minute. Higher, because a client such as Open WebUI refreshes the tokens of all its users from one IP. |
| `MCP_ALLOWED_ORIGINS` | empty | Comma-separated browser origins allowed besides `HOST_URL`'s own. A request with any other `Origin` header gets 403; one without `Origin` (server to server, like Open WebUI) is fine. |

Rate limits count per replica and, with `REDIS_URL`, across replicas.

## Public paths

These must be reachable from the AI client (and the user's browser for
`/oauth/*`) on the API host, without any other auth in front:

| Path | Purpose |
| --- | --- |
| `/mcp` | The MCP endpoint. Without a token: `401` with `WWW-Authenticate: Bearer resource_metadata="…"`. |
| `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource` | Protected resource metadata (RFC 9728). |
| `/.well-known/oauth-authorization-server/oauth` | Authorization server metadata (RFC 8414). |
| `/oauth/*` | Authorize, token, revocation, JWKS and the sign-in interaction. |

On the editor host, `/login/mcp/<id>` must be reachable (it is part of the
normal editor routes). The API's own `/.well-known/openid-configuration` belongs
to the session JWTs and is not part of this.

## OAuth in short

- Authorization code with PKCE, `S256` only. No implicit, password or client
  credentials grant, no dynamic client registration, no CIMD.
- Clients are created by admins (`CAN_MANAGE_MCP_CLIENTS`) in the editor under
  *Settings → MCP clients*. The client secret is shown once and stored as an
  argon2 hash; the redirect URI must match exactly (https, plain http only for
  localhost, no `#`, no `*`). Token endpoint auth is `client_secret_basic`.
- Scopes: `mcp:read`, `mcp:write`, `mcp:dangerous`; see [Access levels](#access-levels).
- Access tokens 1 h, refresh tokens 30 d and rotated on every use; a reused
  refresh token revokes the whole connection. Tokens, codes and handoff codes
  are stored only as SHA-256 hashes (they must be found by value).
- Tokens are bound to this instance and to `HOST_URL/mcp` as audience.
- `/oauth/token/revocation` revokes a client's own tokens.
- A connection stops working when the user is deactivated, loses
  `CAN_LOGIN_EDITOR`, changes their password or resets 2FA, when the client is
  revoked, or after `MCP_REFRESH_TOKEN_TTL_DAYS`.
- Only users who may sign in to the editor (`CAN_LOGIN_EDITOR`) can connect.

### Sign-in and consent

The authorize request ends at the editor (`/login/mcp/<id>`). The user signs in
there as usual, and the consent page shows the client's name, the instance, the
levels to choose from and their risks. *Allow* returns a one-time handoff code (60 s) to the
API, which finishes the OAuth flow; *Deny* ends it with `access_denied`.

Signing in goes through a `LoginProvider` (`libs/mcp/api/src/lib/oauth/login-provider.ts`)
that maps an interaction to a user ID. The one implementation is the editor
handoff. A future external identity provider must **never map an identity to
a user by e-mail address**, only through an explicit link of
(provider + subject) to a user.

## Open WebUI

1. In the editor, *Settings → MCP clients → Add client*. Name it, and enter the
   redirect URI `<Open WebUI URL>/oauth/clients/mcp:<connection ID>/callback`,
   e.g. `https://ai.example.com/oauth/clients/mcp:wepublish/callback`, where
   the connection ID is the ID you will give the connection in Open WebUI.
   Copy the client ID and secret; the secret is shown only once.
2. In Open WebUI: *Settings → Integrations → Tools → Connectors → + → MCP*.
   - Type: **MCP (Streamable HTTP)**
   - URL: the MCP URL the editor shows (`HOST_URL/mcp`)
   - ID: the connection ID from step 1
   - Auth: **OAuth 2.1 (Static)**, with the client ID and secret
   - Advanced: leave *OAuth Scopes* empty (it takes all scopes the instance
     offers, and each user chooses) and *OAuth Resource Parameter* on
     Automatic.
3. *Register Client*, save, then switch the tool on in a chat. Each user signs
   in with their own We.Publish account on first use.

## Claude

Untested against a live Claude, from Claude's connector docs (December 2026).

- **claude.ai, Desktop, mobile:** add a custom connector with the MCP URL and,
  under *Advanced settings*, the client ID and secret of a client whose
  redirect URI is `https://claude.ai/api/mcp/auth_callback`. Claude calls from
  Anthropic's servers, so the public paths above must be reachable from
  there; all its users share Anthropic's IPs, which count against
  `MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE`.
- **Claude Code:** `claude mcp add --transport http wepublish <MCP URL>
  --client-id <id> --client-secret --callback-port 8080`, with a client whose
  redirect URI is `http://localhost:8080/callback`.
- Claude asks for the scopes in the `401` challenge, which therefore names all
  the instance offers. Open WebUI takes them from the metadata instead.

## Not in scope

No external login providers, no dynamic client registration, no MCP
resources or prompts, no subscriptions.
