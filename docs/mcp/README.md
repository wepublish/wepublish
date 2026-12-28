# MCP endpoint `/mcp`

The API can serve the [Model Context Protocol](https://modelcontextprotocol.io)
(revision 2026-07-28, also the 2025 revisions) at `/mcp`, so an AI client such
as Open WebUI can read, and if allowed change, an instance's data **as the
person who signed in**. It is on by default; `MCP_DISABLED=true` switches it
off. How far a connection goes is decided per client and per person, with
reading only as the default of both: see [Access levels](#access-levels).

- Code: `libs/mcp/api` (server, OAuth, GraphQL guard), editor pages in
  `apps/editor/src/app/routes/mcpClients`, `…/routes/mcpConnections` and
  `apps/editor/src/app/mcpConsent.tsx`.
- Transport: Streamable HTTP, stateless (`@modelcontextprotocol/server`), so any
  replica answers any request; no sticky sessions.
- Authorization: an OAuth 2.1 server (`oidc-provider`) mounted under `/oauth`
  that exists only for `/mcp`.

## Access levels

| Level (`McpAccess`) | Scopes | What it may do |
| --- | --- | --- |
| `read` | `mcp:read` | Queries. The denylist applies. |
| `write` | `+ mcp:write` | Content too: articles, pages, their templates, events, authors, tags, images, comments, polls, crowdfundings, navigation and newsletter drafts (they are sent in Mailchimp). Also reviews by the editorial assistant: start and stop one, resolve its findings, have it word a change or a rule. |
| `dangerous` | `+ mcp:dangerous` | `RISKY_FIELDS` too, which is everything about money, giving paid content away, accounts, deliveries, mass mails, settings and code: subscriptions, invoices, member plans, goodies and payments, paywalls, users, roles and consents, print issues and how somebody gets their mail, settings, the rating system, the prompts and rules of the editorial assistant and its pass over all articles, external apps, HTML blocks, banners and letter layouts, mails and letters to many people with their templates and audiences, subscription flows and periodic jobs. |

The denylist applies at every level.

**`write` is not a safe mode.** It can still delete or publish content, also take
the paywall off a single article, and a text the AI reads (a comment, an
article) can talk it into doing so.

**`dangerous` can outlive the connection**: users created and roles changed
through it stay after the client was revoked.

Each level contains the ones below. A client that asks for `mcp:write` alone,
or for no scope at all, is shown `mcp:read` as well, and its token names it.

Three limits apply, the lowest wins:

1. The instance: `MCP_WRITE_ENABLED=false` leaves only `read`.
2. The client: an admin sets `maxAccess` when creating it (default `read`). It
   cannot be changed later; create a new client instead.
3. The person: the consent page offers the levels up to that limit which the
   client asked for, `read` chosen. The person has to accept the risks of the
   level before *Allow* works. This is asked on every new connection; to change
   the level, connect again.

A person has **one connection per client**: connecting the same client again
ends the earlier one with its tokens, so a lower level really is lower. Two
devices that should stay connected side by side need a client each.

**Ending a connection**: everyone sees their own under *AI connections* in the
editor (`/mcp-connections`, in the menu only while `/mcp` runs: `mcpEnabled`)
and can end them there. With
`CAN_MANAGE_MCP_CLIENTS`, *Settings → MCP clients* lists the connections of
everyone. Ending takes effect with the next request and is in the audit log.

**Pausing a client**: when an application causes problems, an admin pauses its
client in *Settings → MCP clients*, or every active client at once
(`pauseMcpClient`, `pauseAllMcpClients`, `resumeMcpClient`,
`resumeAllMcpClients`, with
`CAN_MANAGE_MCP_CLIENTS`). From the next request on, no tool and no GraphQL
runs for any of its connections: every tool call answers with an error text
(`isError`) saying that an administrator of the site paused the application and
nothing was done. `initialize`, `tools/list` and refreshing tokens go on
working, and nothing is `401` or `403`, so clients keep their tokens: after
resuming, everything works again without signing in. A new connection is
refused while it is paused, on a page that says why; one already on the consent
page is told there, in the person's language (`approveMcpAuthorization` refuses
with `MCP_CLIENT_PAUSED`). People see it under *AI connections*. *Resume all*
(`resumeAllMcpClients`) brings every paused client back at once. Revoking
instead ends the connections for good.

## Privacy mode

Keeps data about people away from the AI application, at every level. It is on
by default.

| | |
| --- | --- |
| Not readable | Names, addresses, email addresses, birthdays, photos of users and guests (also by image ID or tag, and after the person or comment was deleted), notes and extra properties of users; the recipient of a gift code; guest names and the source of comments; the email address and the descriptions of an invoice; the note of a print issue; recipients, subjects and errors in the mail log; print and Mailchimp rows; who did something in the audit log, and to which record; the subscription CSV. Searching for people by name, text or email is gone too, or the AI could guess and confirm. For the same reason no account can be created and no comment given to another user. |
| Still readable | IDs, the term, status, plan and amount of subscriptions and invoices, statistics, authors, and the text of articles, pages and comments, **including any name in them**. |

Two settings decide, and the stricter one wins:

1. **The client**: *Enforce privacy mode* is on when an admin creates a client
   and can be changed in the list later (`updateMcpClient`). While it is on,
   nobody can switch the privacy mode off. An admin who lifts it has to confirm
   that private data may then leave the system.
2. **The person**: the consent page always starts with the privacy mode on. If it
   is not enforced, the person may switch it off for their own connection and
   confirms the same.

Enforcing it again applies to existing connections from their next request.
Lifting it changes nothing for them: they stay private until the person connects
again and switches it off.

**Limits.** The privacy mode limits what the AI *reads*:

- With `dangerous` it can still change or delete people's records by their ID.
  It can put HTML code on the website, which then runs in visitors' browsers,
  and write mail templates: their placeholders (`{{user_name}}`, the login link)
  are filled in when the mail goes out, also inside the address of an image or a
  link, which then tells them to that server.
- A comment is readable with the ID of its author and its link. Whoever opens the
  link sees the public name, and so whose ID it is. Comments that are not
  approved are readable too, for moderation.
- Names in neutral text stay: the file name or title of an image in the media
  library, the name of an API token or of an invoice item.
- Photos of people who were deleted before this version are not recognised.
- What the person types into the chat themselves is not filtered.

The lists are `PERSONAL_TYPES` and `PERSONAL_FIELDS` in
`libs/mcp/api/src/lib/graphql/denylist.ts`. Two specs keep them complete:
`privacy-surface.spec.ts` fails on **every** new field, argument, filter and
mutation that the privacy mode would show, until somebody has looked at it, and
`schema-filter.spec.ts` fails on names that look personal.

## Tools

All but the last three are made for the questions an editorial team asks all
day, and for small models: few arguments, short answers, no GraphQL.

| Tool | Level | What it does |
| --- | --- | --- |
| `search` | read | Finds articles, pages, events, authors, tags and images by words, author, tag, date and status. Without words, the newest. Says how many there are. Finds unpublished ones too, marked with `status`; one that is online but only its newer draft matches stays `published`. |
| `fetch` | read | Reads one of them in full as Markdown, by its ID or a pasted link of the website or the editor. Blocks without text are lines such as `[[block 3: image – …]]`; what the teasers of a page show is in `metadata.teasers`. Long texts come in parts. |
| `statistics` | read | Subscriptions, revenue (per currency) and articles in a time range, by month and plan, at most 36 months. Renewal and cancellation rate, and with `to` in the future the renewals that are due and the subscriptions that will end (`upcoming.ending`, already cancelled ones included and counted in `upcoming.cancelled`), are those of the Audience dashboard (`subscriptionSummary`); past figures then stop today. Answers are kept for a minute for the same question and permissions. |
| `comments` | read | Comments waiting for approval, or all of one article or page. Plain text, without names. |
| `save_draft` | write | Creates an article or a page, or changes the title, lead, teaser image, authors, single passages (`edits`) or the whole text, always as a draft. Images from the library (`![caption](image:…)`), quotes (`> …` and `— name`) and video links on lines of their own become blocks; an edit can remove a whole `[[block …]]` line. Tags are added, and visible at once. Never publishes. |
| `publish`, `unpublish` | write | Publish the newest draft now or at a local time, move a planned time, or take it offline (a planned version too only with `all`). |
| `moderate_comments` | write | Approves comments or rejects them with a reason. |
| `upload_image` | write | Loads an image from a public https link into the library (`uploadImageFromUrl`). |
| `design` | read | Colours, fonts and logo of the website, with links to change them in the editor. |
| `change_design` | dangerous | Changes colours (hex or "default"), fonts of the website or the logo; a Google font that is not on the website yet is added as Google spells it, with regular and bold where it has them; a name Google does not have is refused with similar ones. Only what is sent; lighter and darker shades are worked out. Takes effect on the live site at once. |
| `get_schema` | read | `search` finds operations by words, also German and French ones, with the best match in full, `fields` shows their arguments and result types, `types` further types. Mutations only with `mcp:write`, no denied fields; if the better match is one this connection may not use, it is named with the reason, and so are the fields a type lacks here. |
| `graphql_query` | read | Runs exactly one `query`. |
| `graphql_mutate` | write | Runs exactly one `mutation`. At the dangerous level, `createMailSendJob`, `resumeMailSendJob` and several `sendMailTemplateToUser` in one call run only with `confirm` equal to the number of recipients the server counts; without it nothing is sent and the answer gives the number. The same goes, at every level, for `deleteTag` on a tag in use (the number of what has it) and, at the dangerous level, for changes to a mail flow or its events (its subscriptions), to a mail template that automatic mails use (those mails), `setDeliveryModeForAudience` (the people it switches) and `confirmAllDeliverySuggestions` (the suggestions). Rich text that the editor could not open (an unknown node or mark, a text node without characters) is refused with the place and the right shape. |

Reading tools carry `readOnlyHint`; `graphql_mutate`, `publish`, `unpublish`,
`moderate_comments` and `change_design` also `destructiveHint`, `upload_image`
`openWorldHint`.
`search` and `fetch` have the names, arguments and answers ChatGPT expects of a
source for its company knowledge and deep research. Every tool answers with one JSON text; all
but `get_schema`, `graphql_query` and `graphql_mutate` also as `structuredContent`, with an `outputSchema`.

The server's `instructions` are written for each connection: today's date, which
tool for what, what the person may do, the level, the privacy mode and the links
to the editor. Open WebUI passes them on to the model.

- **Forgiving input.** Numbers and lists sent as text, empty values and `null` are
  accepted; an unknown argument is refused with the names of the right ones. GraphQL takes the IDs of
  `search` with their prefix, too (`article:…`).
- **Reasons.** Asking for something that exists but is held back says why: the
  privacy mode, the level, or never available.
- **Links.** They start with `WEBSITE_URL`, which is optional: without it the
  links are those of the API, and pasted links of any website are tried.
- **Formatting.** `save_draft` keeps every block the Markdown cannot show. It
  refuses a text that would lose one, and one that does not start from the newest
  version (`revision`).

**Audit log.** A mutation through `/mcp` leaves the entry
`mcp:<names of the mutations that ran>` with entity `mcp`, and beside it the
usual one of each mutation (e.g. `patchArticle`, with its record) if it needs a
permission. What a reader may do too, such as `cancelUserSubscription`, leaves
only the first. What only a reader does (voting, liking, rating or writing
comments as a reader) is never offered: an AI must not do it in the person's
name. `save_draft` counts as the mutation it
runs. Every entry carries the person, the session `mcp:<grant>`, the client's
name in `tokenName`, the time and whether it worked; the editor shows them as
«<person> via MCP «<client>»». A new connection is in the log as
`mcp:connect:<level>` with the client ID, ending one as `endMcpConnection`,
pausing and resuming clients as `pauseMcpClient`, `pauseAllMcpClients`,
`resumeMcpClient` and `resumeAllMcpClients`. Never
logged: the payload, reads (as in the editor), and calls refused before they
ran, which are only in the server log.

The tools never touch Prisma. They run GraphQL in-process against the API's
own schema with the user's session, so the editor's permission checks apply
unchanged, and the user's permissions are loaded fresh on every request. They
ask with the `preview` header, so `latest` is the draft for people with
`CAN_PREVIEW`.

Over GraphQL, an AI should edit articles and pages with `patchArticle` and
`patchPage`: they keep everything that is left out, where `updateArticle` and
`updatePage` empty it. `blockPatch` keeps single blocks by their position
(`{ keep: 3 }`) and replaces others, `baseRevisionId` refuses the change if
somebody saved in the meantime (`updateArticle` and `updatePage` take it too;
the editor sends it and asks the person before overwriting). For figures there are `subscriptionSummary` and
`revenueSummary`, which count in the database and name no person. Slug, tags and the hidden, shared, paywall and like values are not
part of a draft and change on the live site at once.

**Limits** per operation: depth, complexity, timeout and response size (see the
variables below), 20 fields at the top level, 2000 tokens and the same field
name at most 200 times. At most 4
operations run at once per person and 10 per process; more wait for up to
`MCP_TIMEOUT_MS` and are then refused. An answer that is too long stays valid JSON,
and the field `truncated` says what is missing and how to go on. For
`graphql_query`, lists are shortened first and then texts; the hint names the
field whose `skip` pages the list, or a query that pages the same kind instead.
Tools shorten long texts first, and a `fetch` answer that was cut never carries
`revision`; one that cannot be shortened enough is an error that says to ask
for less. `get_schema` describes only what
fits and names the rest. `take` is at most 100, and a negative `skip` or `take`
is refused. These limits on size do not apply to what the other tools
ask themselves. `fetch` and `save_draft` get one second per call for converting
Markdown and finding edits together (an edit at most half of it, a stored
paragraph a quarter): a text made to take long is refused instead of stopping
the API, and a stored paragraph that takes too long is shown as its own
`[[block …]]` line. Each process keeps the Markdown of the 20 long texts it
converted last, so further parts of a `fetch` cost almost nothing.

**Load.** Every tool call, `get_schema` included, passes a gate
(`MCP_MAX_RUNNING_TOOLS`, `MCP_MAX_RUNNING_TOOLS_PER_USER`): more wait up to 10
seconds and are then refused with an answer saying that nothing was done. One
tool call may look up at most 100 things (changes do not count, so a tool never
stops between two of its changes). When the application hangs up, the tool
stops before its next lookup or change. Besides the limit per person there are
budgets per application and in total (`MCP_CLIENT_RATE_LIMIT_PER_MINUTE`,
`MCP_TOTAL_RATE_LIMIT_PER_MINUTE`). The dashboard queries that load every row
or day of their range (`dailySubscriptionStats`, `revenue`, `expectedRevenue`,
`newSubscribers`, `newDeactivations`, `renewingSubscribers`,
`activeSubscribers`) are never available over MCP; `subscriptionSummary` and
`revenueSummary` answer the same questions. Fields that start many database
queries count more in the complexity (see `MCP_MAX_COMPLEXITY`). A full-text
search needs a word that must be in the text: one of only `-` words or stop
words finds nothing, on the website too. `peerArticles` waits at most 10 s per
partner, a failing event feed is asked again only after 5 minutes, and
`refreshEmailQuality` runs once at a time across replicas. `statistics` keeps
each answer 60 s per process, for the same question and the same permissions
only. `mcpClientLoad(minutes)` (permission `CAN_MANAGE_MCP_CLIENTS`, never over
`/mcp`) gives per application the calls, errors, refusals and their time per
minute, for the last hour and day, and the calls running and waiting on the
answering replica; only counts and client ids are kept, 24 hours, in Dragonfly
(`mcp-load:*`) when `REDIS_URL` is set. *Settings → MCP clients* shows it,
asking again every 30 seconds while the page is in view.

**Logs.** One line per tool call, without what was asked or answered:
`McpServer graphql_query ok client=mcp_… user=… ms=42 bytes=1830` (`ok`,
`failed` or `refused`). `/oauth` logs server errors with the route and the name
of the error.

**Denylist** (`libs/mcp/api/src/lib/graphql/denylist.ts`), at every level:
sessions and tokens, login codes and links, collaboration room keys and
tickets, API/peering/app keys, passwords and 2FA secrets, impersonation,
payment and third-party credentials (Mailchimp, Payrexx, Bexio, Stripe, …),
whose card is charged, mail and letter previews, file uploads, the paid AI
chat, and the MCP clients, connections and consent themselves. `RISKY_FIELDS`
are denied too, except with `mcp:dangerous`. Denied types, fields, arguments
and input fields are removed from the schema that `get_schema`, queries and
mutations are checked against. A new field whose name looks like a credential,
or a new operation that answers with a bare `String`, fails
`schema-filter.spec.ts` until it is listed or explained.

## Environment variables

| Variable | Default | Meaning |
| --- | --- | --- |
| `MCP_DISABLED` | `false` | Set to `true`, the MCP module is not loaded: `/mcp`, `/oauth/*` and the metadata do not exist. Any value but `false` or empty counts as `true`. |
| `MCP_WRITE_ENABLED` | `true` | Whether connections on this instance may get more than `mcp:read`. Any value but `true` or empty switches writing off: `graphql_mutate` is missing, the execution layer refuses mutations, and `mcp:write` and `mcp:dangerous` are never granted and no longer count for existing connections. |
| `HOST_URL` | — (without it MCP stays off) | Public URL of the API. Issuer is `HOST_URL/oauth`, resource (token audience) is `HOST_URL/mcp`. |
| `WEBSITE_URL` | — | Public URL of the website, for links in answers. |
| `EDITOR_URL` | — (without it MCP stays off) | Public URL of the editor; sign-in and consent happen at `EDITOR_URL/login/mcp/<id>`. |
| `APP_SECRET_KEY` | — (required, ≥ 16 chars) | Derives the OAuth cookie keys and the credential stamp (HKDF). |
| `MCP_ACCESS_TOKEN_TTL_SECONDS` | `3600` | Access token lifetime. |
| `MCP_REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh token **and** connection lifetime: after it the user signs in again, however often the token was refreshed. |
| `MCP_MAX_DEPTH` | `10` | Maximum query depth. |
| `MCP_MAX_COMPLEXITY` | `5000` | Maximum query complexity: a field costs 1, a list multiplies its fields by `take` (10 if not set). `subscriptionSummary`, `revenueSummary`, `peerArticles` and `importedEvents` cost 1000 each, `phrase`, `hotAndTrending` and `articles` with `filter.body` 500 each. |
| `MCP_TIMEOUT_MS` | `15000` | Timeout per GraphQL operation, and how long one waits for a free slot. |
| `MCP_MAX_RESPONSE_BYTES` | `40000` | Longer answers are cut, with a hint to ask for less; one more than 50 times as long is refused at once. `fetch` sizes the parts of a long text by it, and `get_schema` stops before it. |
| `MCP_RATE_LIMIT_PER_MINUTE` | `120` | Requests to `/mcp` per user and minute. Also how many bad tokens one IP may send per minute before it gets `429`. A token that keeps sending after its `429` is turned away from twice this number on, before the database is asked. |
| `MCP_CLIENT_RATE_LIMIT_PER_MINUTE` | half of the total (`300`) | Requests to `/mcp` per application and minute on one replica, all its users together. Over it: `429` with `Retry-After: 10`. |
| `MCP_TOTAL_RATE_LIMIT_PER_MINUTE` | `600` | Requests to `/mcp` per replica and minute, everyone together (where the website started to slow down in the load test). Over it: `429` with `Retry-After: 10`. |
| `MCP_MAX_RUNNING_TOOLS` | `4` | Tool calls running at once on one replica; more wait up to 10 s and are then refused. |
| `MCP_MAX_RUNNING_TOOLS_PER_USER` | `2` | The same per person. |
| `DATABASE_STATEMENT_TIMEOUT_MS` | off | Not MCP's own: Postgres cancels any single API statement after this many milliseconds (`-c statement_timeout` in `PrismaService`). Only for a direct connection: through PgBouncer every connection fails with it. There, set the timeout on PgBouncer instead (`connect_query`, see `gotchas-api.md`). |
| `MCP_OAUTH_RATE_LIMIT_PER_MINUTE` | `30` | Requests to `/oauth/*` and `/.well-known/oauth-authorization-server/oauth` per IP and minute, without the token endpoints. |
| `MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE` | `600` | Requests to `/oauth/token` and `/oauth/token/revocation` per IP and minute. Higher, because a client such as Open WebUI refreshes the tokens of all its users from one IP. |
| `MCP_ALLOWED_ORIGINS` | empty | Comma-separated browser origins allowed besides `HOST_URL`'s own. A request with any other `Origin` header gets 403; one without `Origin` (server to server, like Open WebUI) is fine. |

The limits per person and per address count per replica and, with `REDIS_URL`,
across replicas; the budgets per application and in total count on each replica
on its own. A `429` says in `Retry-After` when to come back. If the database is away, `/mcp`
answers `503` and not `401`, so clients keep their tokens.

Expired codes, tokens and grants are deleted every hour, also while MCP is
switched off.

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
  *Settings → MCP clients*. The client secret (256 random bits) is shown once and
  stored as a SHA-256 hash. The redirect URI must match exactly (https, plain http only for
  localhost, no `#`, no `*`); only the port of an http address on this computer may differ
  (RFC 8252), since many desktop applications choose a free one each time. The client sends its secret in the header or the
  body (`client_secret_basic`, `client_secret_post`).
- Scopes: `mcp:read`, `mcp:write`, `mcp:dangerous`; see [Access levels](#access-levels).
- Access tokens 1 h, refresh tokens 30 d and rotated on every use; a reused
  refresh token revokes the whole connection. Tokens, codes and handoff codes
  are stored only as SHA-256 hashes (they must be found by value).
- Tokens are bound to this instance and to `HOST_URL/mcp` as audience.
- `/oauth/token/revocation` revokes a client's own tokens; revoking either one
  ends the connection.
- A connection ends for good when the user is deactivated, changes their
  email address or password or has 2FA switched on or reset, when it is ended in the editor, when
  the client is revoked, or after `MCP_REFRESH_TOKEN_TTL_DAYS`. For We.Publish
  staff (accounts that sign in through We.Publish) it ends after 12 hours.
  Without `CAN_LOGIN_EDITOR`, or without 2FA once the exemption is taken away,
  it stops working until the user has it again.
- Only users who may sign in to the editor (`CAN_LOGIN_EDITOR`) can connect.

### Sign-in and consent

The authorize request ends at the editor (`/login/mcp/<id>`). The user signs in
there as usual, and again if the editor session is older than 10 minutes: a
connection needs the password and, where set up, the 2FA code, not just an
editor left open; a preview session does not count, and support staff signed
in as someone else cannot connect. A We.Publish login counts from when Zitadel
last asked for the password (`auth_time`), and the editor makes it ask again. An account the editor would
make set up 2FA (not exempt from it) cannot connect without it; one that signs in
through the We.Publish login can, since that login has its own 2FA. The consent page shows the client's name, the host the
browser returns to, the account, the levels to choose from and their risks, and the
[privacy mode](#privacy-mode).
*Allow* returns a one-time handoff code (60 s) to the API, which finishes the
OAuth flow; *Deny* ends it with `access_denied`. Only the browser that started
the sign-in can finish it.

Signing in goes through a `LoginProvider` (`libs/mcp/api/src/lib/oauth/login-provider.ts`)
that maps an interaction to a user ID. The one implementation is the editor
handoff. A future external identity provider must **never map an identity to
a user by e-mail address**, only through an explicit link of
(provider + subject) to a user.

## Applications

The create form lists these and fills in name and redirect URI; after creating,
it says where the values go. The list is
`apps/editor/src/app/routes/mcpClients/applications.ts`, the steps are the
`mcpClients.applications` texts. Redirect URIs and steps come from the vendors'
docs and source code (December 2026). **None was tested against the live
product**: connect once before you promise one to a customer.

| Application | Redirect URI | Good to know |
| --- | --- | --- |
| We.Publish We.Assist | `https://chat.wepublish.cloud/oauth/clients/mcp:wepublish-<APP_NAME>/callback` | Our own Open WebUI. See [We.Assist](#weassist-and-open-webui). |
| ChatGPT | `https://chatgpt.com/connector_platform_oauth_redirect` | Set up on the web only. Fixed because we return `iss`; without it ChatGPT uses one address per connection. OpenAI names Business, Enterprise and Edu; do not promise Plus or Pro. |
| Claude (web, Desktop, mobile) | `https://claude.ai/api/mcp/auth_callback` | Sign-in settings cannot be edited later: remove the connector and add it again. |
| Microsoft 365 Copilot | `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect` | PKCE must stay on in the Teams Developer Portal. |
| Gemini Enterprise | `https://vertexaisearch.cloud.google.com/oauth-redirect` | *Enable PKCE Support* is off by default. The Business edition shows no such option: unknown. |
| Perplexity | `https://www.perplexity.ai/rest/connections/oauth_callback` | Organizations on the enterprise subdomain: `https://enterprise.perplexity.ai/rest/connections/oauth_callback`. |
| Open WebUI | `<Open WebUI URL>/oauth/clients/mcp:<connection ID>/callback` | |
| n8n | `https://<host>/rest/oauth2-credential/callback` | n8n Cloud: `https://oauth.n8n.cloud/oauth2/callback`. Grant type *PKCE*. |
| VS Code | `http://127.0.0.1:33418/` | With the slash. Remote windows use `https://vscode.dev/redirect` and need a client of their own. |
| Cursor | `http://localhost:8787/callback` | Cursor on the web: `https://www.cursor.com/agents/mcp/oauth/callback`, a client of its own. |
| Codex | `http://127.0.0.1/callback` | From 0.158.0. Add it with `codex mcp add`: an entry written by hand needs `callback_url` in `config.toml` too. |
| Claude Code | `http://localhost/callback` | |

Choosing an application of a US provider (`usProvider`) shows a notice with the
provider's name and We.Assist as the European alternative. Open WebUI and n8n
have none: people host them themselves, n8n comes from Germany, and where the
data goes depends on the model behind them.

A client has exactly one redirect URI; an application that needs two gets two
clients. `localhost` and `127.0.0.1` are different addresses.

Others that should work, entered by hand: LibreChat
(`<URL>/api/mcp/<server name>/oauth/callback`), Devin
(`https://api.devin.ai/mcp/oauth/callback`), Zed (`http://127.0.0.1/callback`),
Gemini CLI (`http://localhost:7777/oauth/callback`, the same value as
`oauth.redirectUri`).

Not possible today: the Copilot Studio wizard (no PKCE with a fixed client),
the Gemini app for private accounts, Notion and Zapier (no field for a client
ID), AnythingLLM (no OAuth), Junie CLI (no field for a secret).

Claude, ChatGPT and other hosted assistants call from their own servers, so the
public paths above must be reachable from there, and all their users share those
IPs: fetching the metadata counts against `MCP_OAUTH_RATE_LIMIT_PER_MINUTE`,
refreshing tokens against `MCP_OAUTH_TOKEN_RATE_LIMIT_PER_MINUTE`, and calls
with an expired token against `MCP_RATE_LIMIT_PER_MINUTE`. Claude and ChatGPT
ask for the scopes in the `401` challenge, which therefore names all the
instance offers. Open WebUI takes them from the metadata instead.

## We.Assist and Open WebUI

We.Assist is our Open WebUI at `https://chat.wepublish.cloud`. Each instance is
one connection there, and its ID is always `wepublish-<APP_NAME>` in lower case
(`wepublish-local` without `APP_NAME`); the editor shows it to copy. Two
instances with the same `APP_NAME`, such as staging and production of one
medium, share that ID, so only one of them can be connected at a time.

1. In the editor, *Settings → MCP clients → Add client*. Choose *We.Publish
   We.Assist*, or *Open WebUI* and replace the address and the connection ID,
   e.g. `https://ai.example.com/oauth/clients/mcp:wepublish/callback`. The
   connection ID is the ID you will give the connection in Open WebUI. Copy the
   client ID and secret; the secret is shown only once.
2. As an admin in Open WebUI (in We.Assist only We.Publish has these rights): *Settings → Integrations → Tools → Connectors → + → MCP*.
   - Type: **MCP (Streamable HTTP)**
   - URL: the MCP URL the editor shows (`HOST_URL/mcp`)
   - ID: the connection ID from step 1
   - Auth: **OAuth 2.1 (Static)**, with the client ID and secret
   - Advanced: leave *OAuth Scopes* empty (it takes all scopes the instance
     offers, and each user chooses) and *OAuth Resource Parameter* on
     Automatic.
3. *Register Client*, save, then switch the tool on in a chat. Each user signs
   in with their own We.Publish account on first use.

## Not in scope

No external login providers, no dynamic client registration, no MCP
resources or prompts, no subscriptions.
