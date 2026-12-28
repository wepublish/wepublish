# External services

Integration notes for one area live in path-scoped rules that load when you touch
matching files:

- Payment Provider: [external-payment.md](../rules/external-payment.md)
- Email Provider: [external-mail.md](../rules/external-mail.md)
- PDF Renderer: [external-letters.md](../rules/external-letters.md)
- We.Publish login (auth.wepublish.cloud): [external-login.md](../rules/external-login.md)
- AI providers (v0, Claude, OpenAI, Gemini, We.Assist) and the editorial assistant: [external-ai.md](../rules/external-ai.md)

## Analytics Provider

Website tracking (website settings; Next tenants render `ThirdPartyScripts`
from `@wepublish/utils/website/next` in `pages/_app.tsx`, TanStack tenants
render `Analytics` from `@wepublish/utils/website/tanstack` in `src/app.tsx` —
add a new script to both):

- Google Analytics
- Google Tag Manager
- Plausible
- Piwik PRO
- Umami (Umami Cloud script, key = website ID; optional `excludedSearchParams`
  are stripped from `url`/`referrer` by an inline `data-before-send` hook from
  `libs/utils/website/src/lib/umami-before-send.ts`, rendered before the tag)

Hot & Trending (analytics integrations, `settings.analyticsProvider`):

- Google Analytics (`libs/google-analytics/api`, row `google-analytics`)
- Plausible (`libs/plausible/api`, row `plausible`, Stats API v2)
- Umami (`libs/umami/api`, row `umami`, `/websites/:id/metrics`)

Each row is created on boot by its `*DbConfig.initDatabaseConfiguration()`.
The `hotAndTrending` flag picks the provider that answers the `hotAndTrending`
query (`AnalyticsProviderHotAndTrendingDataSource` in `libs/article/api`);
setting it on one row clears it on the others. Plausible and Umami keep their
api key encrypted in `credentials` and take an optional `url` for self-hosting.

## We.Publish One

The One dashboard (`WEP_ONE_URL`) and the API authenticate each other with EdDSA
JWTs verified against the other side's JWKS — no shared secret, no stored
credentials. `libs/one/api` holds the client, the heartbeat and the guards;
`@OneScopedJwt(scope)` is the only way into a One-facing resolver, and the
global guard denies anything without it.

One has no impersonation API any more. We.Publish support impersonates from
the editor instead (see the We.Publish login below).

**Feature toggles** come from One too: per medium, staff-only (One's
`ClientFeatures`).
- Every heartbeat sends the registry (`FEATURES` in `libs/features`). One
  answers `200 {features: {key: bool}}`, the complete state, which
  `FeaturesService.apply` stores in `medium_features`; a key One leaves out is
  switched off.
- One also pushes a change at once via `applyMediumFeatures` (scope
  `write:features`).
- A `204`, an older One or One being down changes nothing: the last known
  state stays. `WEP_FEATURES=a,b` switches flags on locally or in review
  builds without One.
