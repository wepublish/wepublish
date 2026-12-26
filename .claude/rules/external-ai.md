---
paths:
  - "libs/ai/**"
  - "libs/settings/api/src/lib/integrations/ai-settings*"
  - "apps/editor/src/app/routes/integrations/aiIntegration*"
---

# AI providers and the editorial agent

AI integrations are rows of `SettingAIProvider` (`settings.aiprovider`,
editor: Integrations → AI). `apiKey` is encrypted with `SecretCrypto` and never
returned (`isApiKeySet`).

| `AIProviderType` | Used by | Call |
| --- | --- | --- |
| `V0` | HTML block assistant (`libs/ai/api/src/lib/v0.resolver.ts`) | row id is the fixed `v0` (seeded); `deleteAISetting` refuses it |
| `ANTHROPIC` | editorial agent | `@anthropic-ai/sdk`, streamed; empty `model` means `claude-opus-5-5` |
| `OPENAI` | editorial agent | `POST {url or api.openai.com/v1}/chat/completions` |
| `GEMINI` | editorial agent | `POST …/v1beta/models/{model}:generateContent` |
| `WE_ASSIST` | editorial agent (We.Assist, the We.Publish LiteLLM gateway) | `POST {url}/chat/completions`, key as Bearer token, no `response_format` (any model may answer). Without a url see below |

- `AiChatService` (`libs/ai/api/src/lib/chat`) is the only way to a chat
  provider: `providers()`, `resolveProvider(preferredId)` (the chosen one, else
  the first configured) and `complete(providerId, request)`, which answers
  JSON for `request.jsonSchema`. A new provider is an enum value, an adapter
  there, and a name in `aiProviderNames`
  (`apps/editor/src/app/routes/integrations/aiIntegration.schema.ts`), which
  also decides which fields the form asks for.
- The Anthropic adapter sends `fallbacks: 'default'` with the beta
  `server-side-fallback-2026-07-01` for the models that support it, unless a
  custom `url` is set. Check `stop_reason` before reading content.
- We.Assist takes two kinds of `sk-…` keys that look alike: a virtual key of
  the gateway (`api.ai.wepublish.cloud/v1`) and a personal key from Open WebUI
  (`chat.wepublish.cloud/api`). Without a url, `atOpenAiAddress` tries both
  (`WE_ASSIST_URLS`) and moves on only after a 401; the address that took a key
  is remembered in memory by the key's hash.
- `aiSettingCheck(id, apiKey, url)` lists the models a key may use and names
  what is wrong otherwise; it saves nothing. The integration form
  (`aiConnectionFields.tsx`) runs it on opening and on blur of key or url,
  never while typing, so no key is sent to a half-typed address.
- A We.Assist virtual key only reaches the models the gateway team granted it:
  `GET /v1/models` lists them, anything else answers 403
  `team_model_access_denied`.

## Editorial agent («Redigier-Agent»)

`libs/ai/api/src/lib/editorial-agent` and `libs/ai/editor`; tables `ai.*`.

- One `EditorialAgent` row (`key = 'default'`) holds the shared prompt and the
  optional provider. `EditorialSubAgent` rows are the points of view; the
  defaults in `default-agents.ts` are written on first read. A sub-agent with
  `usePreviousPublications` also gets the three latest publications (same
  authors first) as a style reference.
- `startEditorialAgentRun(articleId)` stores a run with one `RUNNING` sub-run
  per active sub-agent and answers at once; `execute()` is **not awaited** and
  runs the sub-agents in parallel. The editor polls
  `latestEditorialAgentRun`. A run still `RUNNING` after 15 minutes
  (an API restart) is failed lazily on the next read; a running run is reused
  instead of starting a second one.
- Every finding has a `relevance` (0–100) and comes sorted by it. Sub-agents
  rate their own; when all have answered, `closeReview` (`closing.ts`) makes
  one more model call that weighs all findings against each other and writes
  `run.summary`, the feedback to the author (cut to 4 sentences in code). The
  run stays `RUNNING` until then. If that call fails, the review is still
  `COMPLETED`, without a summary and with the sub-agents' own ratings.
- The editor filters by relevance and sub-agent and hides resolved findings
  unless asked for them (`filterFindings` in `review.ts`), and the filter also decides markers and counts. The default
  threshold (`defaultRelevance`) shows about half; it is computed because
  models differ in how high they rate.
- Findings carry a `blockIndex` into the reviewed revision. The editor ties
  them to block keys only while that revision is on screen and unchanged
  (`anchorBlocks` in `libs/ai/editor/src/lib/review.ts`); otherwise it shows
  the stale notice and no block markers.
- Block markers are generic: `BlockAnnotationsContext` in
  `libs/ui/editor/src/lib/atoms/blockAnnotations.tsx`, read by `BlockList`.
  Pages and newsletters can reuse it; the run itself is still article-only
  (`article-text.ts`, `articleId` on the run).
- A finding is tied to its place by its `quote`, searched in the **rendered**
  blocks (`locateBlockText` in `libs/ui/editor/src/lib/atoms/blockText.ts`:
  textareas and TipTap content under `[data-block-key]`, typographic
  differences ignored). `BlockTextHighlight` draws the marks as an overlay, so
  nothing is written into the document. Accepting a `replacement` needs
  exactly one exact match and goes through the field's own change path (an
  `input` event, or a TipTap transaction via `dom.editor`); never write the
  block state directly.
- A finding with only a `suggestion` gets «Mit KI umsetzen»: the editor sends
  the text as it is on screen (`readBlockText`, unsaved changes included) to
  `draftEditorialAgentChange`, and word-for-word edits come back
  (`change.ts`), or a note when a person has to act. The API stores and changes
  nothing; `applySuggestion` places all edits or none, each needing exactly
  one exact match. `replaceBlockText` swaps only the words that differ
  (`wordChanges.ts`), otherwise links inside the passage would be lost.
- Testing against a real article: the editor autosaves, so block the save
  mutations in the test browser.
- `EditorialAgentRule` rows are the newsroom's rules. The active ones are added
  to every sub-agent's system prompt (`renderRules` in `prompts.ts`) and go
  before the sub-agent's own instructions. A rule keeps who created and last
  changed it (user or API token) and the finding it came from; the editor
  lists them under `/editorial-agent/rules`.
- From 1700px the review panel is docked: it sets `--wep-docked-panel-width`
  on the root element and the shell in `apps/editor/src/app/base.tsx` gives up
  that width. Below, it is a modal drawer that closes when a finding is shown.
- Permissions: `CanGetEditorialAgent`, `CanUpdateEditorialAgent`,
  `CanRunEditorialAgent` (admin and editor by default).
