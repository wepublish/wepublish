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
  owner, expiry, active, `CAN_LOGIN_EDITOR`, credential stamp, 2FA). Keep them all:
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
- **A paused client (`McpClient.pausedAt`) answers tool calls with `isError`
  text, never `401`/`403`**: clients throw their tokens away on those, and
  resuming must work without a new sign-in. `verifyAccessToken` reads it with
  the client (`paused` in the client metadata) and `McpServerService.run`
  refuses, so no tool and no GraphQL runs. Refreshing stays allowed; a new
  connection is refused at the interaction with a `403` page, and
  `approveMcpAuthorization` with `MCP_CLIENT_PAUSED` (`@wepublish/permissions`),
  which the consent page translates.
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
  confirms an email), and masks email addresses in error messages. `get_schema`
  still names a removed field below its type (`# Left out here:`, with the
  reason), so a spec checks the type's lines, not the whole text. New personal
  fields: see [gotchas-api.md](gotchas-api.md).
- **An access token carries only scopes that were requested**, whatever the
  grant holds. `McpOAuthService.handle` therefore adds the lower levels to the
  `/auth` request (a client may ask for `mcp:write` alone). Do not move this
  into a `provider.use` middleware: oidc-provider derives its mount path by
  finding `req.url` in `req.originalUrl`, so both must change together.
- **Connecting again deletes every earlier grant of the same person and client
  with its tokens**, or a refresh token of a higher level would live on for 30
  days. The new grant is saved first, so a failure leaves the old one working.
- **Connecting needs a sign-in of the last 10 minutes** (`assertSignedInRecently`,
  on `mcpAuthorizationRequest` and `approve`; the consent page sends an older
  session through `/logout?next=`; a `preview` or `impersonation` session never
  counts: neither needed the person's password; a We.Publish login counts from
  Zitadel's `auth_time`, kept as `sessions.authenticatedAt`, and the editor asks
  Zitadel for `prompt=login` when `next` is under `/login/mcp/`), and 2FA unless the
  account is `totpExempt` or has a `wepublishLoginSubject` (it can only sign in
  through the We.Publish login, which has its own 2FA). `hasTwoFactor` is
  checked on every call too, so taking the exemption away ends a connection. The editor's own 2FA duty is enforced only in its login page,
  not by `createSession`, so this is the API's only check of it.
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
- **New GraphQL the AI can reach needs descriptions** (`schema-descriptions.spec.ts`,
  dangerous level, privacy off): root fields, arguments, input fields, enum
  values. `undescribed.txt` holds the old gaps and only shrinks; `-u` only drops
  lines: `pnpm nx test mcp-api schema-descriptions --skip-nx-cache -u` (file name
  before `-u`). No description or deprecation reason may name a root field MCP
  removes (`naming-removed.txt`; a plain word such as `revenue` goes in by hand).
  Commit `undescribed.txt` with the descriptions it depends on.
- **Specs that read `apps/api-example/schema-v2.graphql` spell out that path**:
  `.nxignore` hides the file, so `tools/ci/nx-scoped.sh` finds them with
  `git grep`, and `mcp-api:test` hashes it through a `runtime` input
  (`git hash-object …`, after `"..."`). A reader in another project needs the
  same input, or Nx Cloud replays an old pass.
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
- **Images, quotes and videos in a text come only from new lines that form a
  whole block** (`fits` in `content-markdown.ts`): a top-level paragraph or
  quote, never inside a list or code, and for quotes and videos only text the
  AI wrote anew (`freshIn` in `save-draft.ts`, otherwise `changedPart` against
  the stored text). Without this, an edit to one word turns stored links and
  in-text quotes into blocks.
- **Text a person or the AI sends must not stop the API**: a regex with two
  quantifiers over the same characters, or a loop over a loop, takes seconds for
  a text made for it. Markdown and edits run inside `timeLimit`
  (`content/time-limit.ts`), which also stops a regex; new parsing goes in there.
  One budget per tool call (`conversionTime()`, created right before the
  synchronous work, never before an `await`), passed to `renderBlocks`,
  `patchFromMarkdown` and `applyEdits`. Many small pieces go through
  `eachInTime` (50 per vm entry): entering the vm costs more than a paragraph.
  Rendered Markdown is cached by a hash of the blocks, not by revision id
  (poll questions and template names change without a new revision).
- **Load limits live in `src/lib/load`** (`readMcpLoadLimits`, not `McpConfig`,
  whose spec pins its shape). `ToolGate` (4 / 2 per person) wraps the
  executor's `OperationSlots` (10 / 4): keep the outer limits at most the inner
  ones and never run a tool's lookups in parallel, or they deadlock. A tool call
  may make 100 lookups (`call-guard.ts`); changes are not counted.
- **Fields that fan out into many database queries are priced** in
  `operation-guard.ts` (`PRICES`, `SEARCH`); a new resolver that queries per
  day, month, peer or row goes in there, or into `DENIED_FIELDS` if it has no
  limit at all, like the dashboard lists. `statistics` caches answers 60 s keyed
  by range, today, topics and the caller's permissions (`keyOf`): anything new
  the answer depends on goes into the key, or people get each other's numbers.
- **Tools that act on an article or a page find it with `findTarget`**
  (`tools/target.ts`): a bare id is tried as an article, then as a page, and
  only where the person has the rights; one that is not a UUID or cuid is
  tried as a slug too, and the page with the empty slug is the front page.
  `unpublish` refuses to take a planned version offline unless asked with `all`.
- **`uploadImageFromUrl` loads only through `fetchPublicImage`**
  (`libs/image/api/src/lib/image-fetcher`): https only, the address checked
  after the DNS lookup on every redirect, size and type checked on the bytes.
  A plain `fetch` there lets the AI read the internal network. The API needs
  `undici` in `apps/api-example/package.json` for it.
- **A part of a long text has no `revision`**: sent back as `text`, it would
  delete the other parts. Keep it that way in `fetch`.
- **A `next` hint is the complete next call as JSON** (`again` in `search.ts`,
  `comments.ts`), with the arguments of the current call. Page 2 of a search
  without `type` continues after the 10 articles of the mixed page 1, so its
  `skip` is 10, not 20. Tool answers are cut by `fitToolAnswer`, which shortens
  texts before it drops entries and removes `metadata.revision`.
- **An edited paragraph is paired with the stored one it replaces** (`settle` in
  `content-markdown.ts`), which is how link targets, alignment and empty
  paragraphs survive. What Markdown cannot show and is not carried over there must
  count in `hasLooks`, so that the answer says it was lost.
- **`change_design` writes exactly `{palette, typography}`** and drops stored
  values that `assertTheme` (`libs/settings/api/.../theme-guard.ts`) would
  refuse, naming them in its note. The guard sits in
  `WebsiteSettingsService.updateSettings`, so it protects every caller. It takes
  only what the editor sends: hex with 3, 6 or 8 digits or null, no rgb()/hsl()
  (the editor theme page crashes on them), no `<{};` in typography
  (`allVariants.fontFamily` goes raw into GlobalStyles). Shades truncate like
  MUI; `design.spec.ts` pins them against `createTheme`.
- **Google fonts come from one list**, `libs/utils/src/lib/google-fonts.json`
  (`@wepublish/utils/google-fonts`): the editor's font picker offers it,
  `font-guard.ts` refuses a new or changed Google font that is not on it or
  asks for a weight or style it lacks, and `change_design` takes Google's
  spelling from it. A typo would otherwise go live: Google answers 400 for a
  stylesheet of only unknown names and drops them silently next to known ones;
  an empty weight list fails the whole stylesheet. Fonts already stored pass
  unchanged. Refresh the file from the Google Fonts API (family and variants).
- **Mass sends need `confirm`** (`server/mail-sends.ts`): `graphql_mutate`
  counts the recipients with the person's rights and runs `createMailSendJob`,
  `resumeMailSendJob` or several `sendMailTemplateToUser` only when the tool
  call's `confirm` equals that count. It proves the model saw the number, not
  that the person said yes. A new mutation that mails many people goes in there.
  **Changes that reach many need it too** (`server/wide-changes.ts`, every
  level): deleting a tag in use, a mail flow or its events, a mail template
  automatic mails use, switching an audience's delivery channel, applying all
  delivery suggestions; nothing reached, no `confirm`. A new mutation that
  changes what many people get goes in `COUNTERS` there, with its count query in
  `COUNTING_CONTENT` (write) or `COUNTING_SETTINGS` (dangerous). Both guards
  parse through `mutation-arguments.ts` and count every call whose arguments
  it can read; one it cannot read fails at run time, but never lets the others
  through, because GraphQL runs them anyway. When a failing field nulls a
  mutation's whole `data`, the answer's `note` names the fields that ran.
- **`graphql_mutate` refuses rich text Tiptap cannot load** (`server/rich-text.ts`,
  MCP only: the `RichText` scalar takes any object). An unknown node or mark, a
  text node without characters, or `content`/`marks` that are not lists make
  the editor open the whole text empty, and saving it then deletes the text. A
  node or mark added to `richtextExtensions` (`libs/richtext/editor`) goes into
  `NODES`/`MARKS` there too, or MCP refuses it.
- **`PartialType` keeps default values**: pass `{ omitDefaultValues: true }` for
  a patch input, or a left-out argument is saved as its default.
- **A new credential-like GraphQL field, or an operation that answers with a
  bare `String`,** fails `schema-filter.spec.ts` until it is in
  `graphql/denylist.ts` or explained in the spec.
- **Bad tokens are counted per address but never block a good one**
  (`mcp.http.spec.ts`): many people share one address (We.Assist's server, a
  newsroom). A bad token past the limit still costs one indexed lookup.
- **`withPlainIds` turns only a whole string `article:<id>` into the bare id**;
  in a document only string literals, never block strings or comments. Ids are
  typed `String` here, so it cannot go by type.
- **Rate limits per address use `clientAddress`**
  (`@wepublish/utils/api/client-address`), never `IPFromRequest`, which
  believes whatever `X-Forwarded-For` the caller sends.
