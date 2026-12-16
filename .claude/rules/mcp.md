---
paths:
  - "libs/mcp/**"
  - "apps/editor/src/app/routes/mcpClients/**"
  - "apps/editor/src/app/mcpConsent*"
---

# MCP endpoint (`libs/mcp/api`)

Overview, env vars, public paths and the Open WebUI setup: [docs/mcp/README.md](../../docs/mcp/README.md).

- **`McpModule` is imported unless `MCP_DISABLED=true`**, or `HOST_URL` or
  `EDITOR_URL` is missing, decided when `app.module.ts` is loaded. A spec that
  needs it stubs those two in `vi.hoisted` and imports statically;
  `vi.resetModules` + a dynamic import of `AppModule` fails with _multiple types
  named PageInfo_. `McpClientModule` (the editor's GraphQL) is always loaded so
  the schema does not depend on the flag.
- **`AccessToken.find` checks neither the grant nor the account.**
  `McpOAuthService.verifyAccessToken` checks the audience, the client (a revoked
  client reads as missing) and `McpAccountService.userForGrant` (grant row,
  owner, expiry, active, `CAN_LOGIN_EDITOR`, credential stamp). Each check is
  pinned by `mcp.http.spec.ts`; none is redundant.
- **The credential stamp** is an HMAC over the password hash and the TOTP
  secret, stored on the grant. Changing what goes into it signs out every
  connection once.
- **`oidc-provider` is ESM only**: named imports. It loads in the webpack
  bundle through Node 22's `require(esm)`. `/oauth` is in `skipPrefixes` of
  `apps/api-example/src/body-parsers.ts` because oidc-provider reads its own
  bodies.
- **Issuer is `HOST_URL/oauth`, not the host**: the API's
  `/.well-known/openid-configuration` belongs to the session JWTs.
- **Sentry**: `/mcp` and `/oauth` are never traced, `/mcp` errors are dropped
  and `/oauth` events are cut to method and path
  (`libs/utils/api/src/lib/sentry/api-config.ts`, the API only: websites share
  `getServerConfig` and may have an `/mcp` page of their own). Tool input and output must never be
  logged; log error names only.
- **A new credential-like GraphQL field, or an operation that answers with a
  bare `String`,** fails `schema-filter.spec.ts` until it is in
  `graphql/denylist.ts` or explained in the spec.
- **Rate limits per address use `clientAddress`**
  (`@wepublish/utils/api/client-address`), never `IPFromRequest`, which
  believes whatever `X-Forwarded-For` the caller sends.
