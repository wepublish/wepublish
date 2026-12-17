---
paths:
  - "libs/mcp/**"
  - "apps/editor/src/app/routes/mcpClients/**"
  - "apps/editor/src/app/routes/mcpConnections/**"
  - "apps/editor/src/app/mcpConsent*"
---

# MCP endpoint (`libs/mcp/api`)

Overview, env vars, public paths and the setup of each AI application: [docs/mcp/README.md](../../docs/mcp/README.md).

- **`McpModule` is imported unless `MCP_DISABLED=true`**, or `HOST_URL` or
  `EDITOR_URL` is missing, decided when `app.module.ts` is loaded. A spec that
  needs it stubs those two in `vi.hoisted` and imports statically;
  `vi.resetModules` + a dynamic import of `AppModule` fails with _multiple types
  named PageInfo_. `McpClientModule` (the editor's GraphQL) is always loaded so
  the schema does not depend on the flag.
- **`AccessToken.find` checks neither the grant nor the account.**
  `McpOAuthService.verifyAccessToken` checks the audience, the client (a revoked
  client reads as missing) and `McpAccountService.userForGrant` (grant row,
  owner, expiry, active, `CAN_LOGIN_EDITOR`, credential stamp). Keep them all:
  some overlap with what oidc-provider does today, so no spec fails without them.
- **The credential stamp** is an HMAC over the email address, the password hash,
  the TOTP secret (only while 2FA is on: opening the setup already stores one)
  and the We.Publish login subject, stored on the grant. Changing what goes into
  it signs out every connection once. `PrismaService` leaves the password and
  the TOTP secret out of every result: a query for the stamp must select them by
  name, or it is a constant.
- **The stamp and `active` only block a grant, they do not delete it**: resetting
  2FA or reactivating an account would bring it back. So
  `AuthenticationService.revokeUserSessions(userId)` without options deletes the
  user's `mcpOAuthArtifact` rows too.
- **`verifyAccessToken` throws when the database fails** and the controller
  answers `503`. Turning that into `401` makes clients throw their tokens away.
  `@ChecksOwnToken()` keeps the global session guard off `/mcp`: it would look
  the token up as an editor session first and answer `500`.
- **`oidc-provider` is ESM only**: named imports. It loads in the webpack
  bundle through Node 22's `require(esm)`. `/oauth` is in `skipPrefixes` of
  `apps/api-example/src/body-parsers.ts` because oidc-provider reads its own
  bodies.
- **Issuer is `HOST_URL/oauth`, not the host**: the API's
  `/.well-known/openid-configuration` belongs to the session JWTs.
- **Access levels** (`read`, `write`, `dangerous`) are the minimum of
  `MCP_WRITE_ENABLED`, the client's `maxAccess` and the person's choice on the
  consent page; `mcpScopes` maps them to scopes. `write` is restricted, not
  safe: never call it safe in copy or docs. `mcp:dangerous` lifts only
  `RISKY_FIELDS`; secrets, sign-in and the MCP administration stay denied. The
  client's `maxAccess` is checked again on every request.
- **Privacy mode** is separate from the levels and works with each of them. It is
  off only if the client's `enforcePrivacyMode` **and** the grant's
  `privacyMode` are explicitly `false`; anything else, `null` included, means
  on. Both are read on every request (`verifyAccessToken`), so enforcing it
  again works at once. Lifting it does not change existing connections: the
  person has to connect again and switch it off. It removes `PERSONAL_TYPES` and
  `PERSONAL_FIELDS` from the schema, search filters included (a filter by email
  confirms an email), and masks email addresses in error messages. New personal
  fields: see [gotchas-api.md](gotchas-api.md).
- **An access token carries only scopes that were requested**, whatever the
  grant holds. `McpOAuthService.handle` therefore adds the lower levels to the
  `/auth` request (a client may ask for `mcp:write` alone). Do not move this
  into a `provider.use` middleware: oidc-provider derives its mount path by
  finding `req.url` in `req.originalUrl`, so both must change together.
- **Connecting again deletes every earlier grant of the same person and client
  with its tokens**, or a refresh token of a higher level would live on for 30
  days. The new grant is saved first, so a failure leaves the old one working.
- **The sign-in is bound to its browser**: `completeInteraction` redeems the
  handoff code first, then compares the interaction and the cookie set when it
  started. Without it, someone could have another person finish their sign-in.
- **A scope the person did not choose must be rejected on the grant**
  (`rejectResourceScope`), or oidc-provider asks for consent in a loop.
  `loadExistingGrant` ignores the browser session on purpose: otherwise a
  reconnect within its 10 minutes skips the consent page and keeps the old
  level.
- **The `401` challenge names every scope**: Claude asks for exactly those.
- **A client with an http loopback redirect URI is `application_type: 'native'`**:
  only then does oidc-provider ignore its port, which Zed, Codex and Claude Code
  need. Host and path still match exactly.
- **`iss` in the authorization response decides ChatGPT's redirect URI**: without
  it, ChatGPT uses an address per connection and the one in `applications.ts` is
  refused. `mcp.http.spec.ts` pins it.
- **We.Assist's connection ID is `wepublish-<APP_NAME>` in lower case**
  (`applications.ts`) and part of its redirect URI. Renaming it on one side only
  breaks the sign-in.
- **Sentry**: `/mcp` and `/oauth` are never traced, `/mcp` errors are dropped
  and `/oauth` events are cut to method and path
  (`libs/utils/api/src/lib/sentry/api-config.ts`, the API only: websites share
  `getServerConfig` and may have an `/mcp` page of their own). Tool input and output must never be
  logged; log error names only.
- **A new mutation fails `schema-filter.spec.ts`** until it is in `RISKY_FIELDS`,
  `DENIED_FIELDS` or the spec's `WRITE_MUTATIONS`. *Write* is content. Into
  `RISKY_FIELDS` goes everything about money (subscriptions, invoices, plans),
  giving paid content away (paywalls, goodies), consents, deliveries,
  accounts and rights, mails to many people, settings and code on the site. Into `DENIED_FIELDS`: a query that
  renders a template for a real person (login links), and one that is not only
  reading. The filter also takes `Input.field` and `Type.field(argument:)`.
- **The tools in `src/lib/tools` run GraphQL like everybody else**, through
  `GraphqlExecutor.ask`: never hand them Prisma or the full schema. Their
  documents must be valid at each level they are offered at, with the privacy
  mode on too; `documents.spec.ts` checks all of them.
- **Text of the tools is part of the product.** Small models (We.Assist runs one)
  act on the names, descriptions, `instructions.ts` and error messages alone. An
  error says what to do next. Keep ChatGPT's `search`/`fetch` contract
  (`results[].id/title/url`, `id/title/text/url`).
- **`structuredContent` must be exactly the JSON of the text**: Open WebUI passes
  on only the text, others only the structure. Both come from `fitAnswer`.
- **`[[block …]]` lines are parsed back** (`content-markdown.ts`): a change to how
  a block is written needs the reverse in `patchFromMarkdown`, or `save_draft`
  loses blocks or refuses everything.
- **Text a person or the AI sends must not stop the API**: a regex with two
  quantifiers over the same characters, or a loop over a loop, takes seconds for
  a text made for it. Markdown and edits run inside `timeLimit`
  (`content/time-limit.ts`), which also stops a regex; new parsing goes in there.
- **A part of a long text has no `revision`**: sent back as `text`, it would
  delete the other parts. Keep it that way in `fetch`.
- **An edited paragraph is paired with the stored one it replaces** (`settle` in
  `content-markdown.ts`), which is how link targets, alignment and empty
  paragraphs survive. What Markdown cannot show and is not carried over there must
  count in `hasLooks`, so that the answer says it was lost.
- **`PartialType` keeps default values**: pass `{ omitDefaultValues: true }` for
  a patch input, or a left-out argument is saved as its default.
- **A new credential-like GraphQL field, or an operation that answers with a
  bare `String`,** fails `schema-filter.spec.ts` until it is in
  `graphql/denylist.ts` or explained in the spec.
- **Rate limits per address use `clientAddress`**
  (`@wepublish/utils/api/client-address`), never `IPFromRequest`, which
  believes whatever `X-Forwarded-For` the caller sends.
