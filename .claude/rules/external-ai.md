---
paths:
  - "libs/ai/**"
  - "libs/settings/api/src/lib/integrations/ai-settings*"
  - "apps/editor/src/app/routes/integrations/aiIntegration*"
---

# AI providers and the editorial assistant

AI integrations are rows of `SettingAIProvider` (`settings.aiprovider`,
editor: Integrations → AI). `apiKey` is encrypted with `SecretCrypto` and never
returned (`isApiKeySet`).

| `AIProviderType` | Used by | Call |
| --- | --- | --- |
| `V0` | HTML block assistant (`libs/ai/api/src/lib/v0.resolver.ts`) | row id is the fixed `v0` (seeded); `deleteAISetting` refuses it |
| `ANTHROPIC` | editorial assistant | `@anthropic-ai/sdk`, streamed; empty `model` means `claude-opus-5-5` |
| `OPENAI` | editorial assistant | `POST {url or api.openai.com/v1}/chat/completions` |
| `GEMINI` | editorial assistant | `POST …/v1beta/models/{model}:generateContent` |
| `WE_ASSIST` | editorial assistant (We.Assist, the We.Publish LiteLLM gateway) | `POST {url}/chat/completions`, key as Bearer token, no `response_format` (any model may answer). Without a url see below |

- `AiChatService` (`libs/ai/api/src/lib/chat`) is the only way to a chat
  provider: `providers()`, `resolveProvider(preferredId)` (the chosen one, else
  the first configured) and `complete(providerId, request)`, which answers
  JSON for `request.jsonSchema`; `request.signal` ends an open request. A new provider is an enum value, an adapter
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

## Editorial assistant («Redigier-Assistent»)

Code, GraphQL, tables and permission ids still call it `EditorialAgent`; people
only ever see «assistant». A sub-agent is a «Fachassistent» (EN «specialist
assistant», FR «assistant spécialisé») in every text; never write «Agent» in the
UI.

`libs/ai/api/src/lib/editorial-agent` and `libs/ai/editor`; tables `ai.*`.

- One `EditorialAgent` row (`key = 'default'`) holds the shared prompt and the
  optional provider. `EditorialSubAgent` rows are the points of view; the
  defaults in `default-agents.ts` are written on first read.
- `startEditorialAgentRun(articleId)` stores a run with one `RUNNING` sub-run
  per active sub-agent and answers at once; `execute()` is **not awaited** and
  runs the sub-agents in parallel. The editor polls
  `latestEditorialAgentRun`. A run still `RUNNING` after 15 minutes
  (an API restart) is failed lazily on the next read; a running run is reused
  instead of starting a second one.
- `latestEditorialAgentRuns(articleIds)` answers for up to 100 articles at once.
  The article list shows it as a column and starts, repeats and stops reviews
  from there.
- `stopEditorialAgentRun(id)` sets the run and its running sub-runs to `STOPPED`
  first and then aborts the open requests of this API instance. Every later
  write asks for `status: RUNNING`, so an answer that still arrives, also on
  another instance, changes nothing. Keep that condition on new writes.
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
- Findings carry a `blockIndex` into the reviewed revision, but every autosave
  creates a new one. `editorialAgentRunPlacement(runId, revisionId)` compares
  the two (`block-placement.ts`): where each block is now, which findings quote
  a passage that is gone, and how much of the text is new. `anchorBlocks` in
  `libs/ai/editor/src/lib/review.ts` ties the findings to block keys with it
  and follows them from there. Staleness is told per finding («Stelle
  geändert») and, from `MUCH_NEW_TEXT` on, in one quiet line. Do not bring back
  a notice for the whole article: autosave would raise it at the first edit.
- There is no side panel. The findings are comments in the text, as in a word
  processor: `BlockComments` (`libs/ui/editor/src/lib/atoms/blockComments.tsx`)
  draws an icon at the height of each passage, a soft mark on it and one card
  for the open comment, all as an overlay; it also reports the order in the
  text (`onArrange`), which previous/next follow. The header button opens
  `EditorialAgentOverview`: the feedback in short, each sub-agent's in depth,
  and the filter. `BlockComments` is generic, so pages and newsletters can
  reuse it; the run itself is still article-only (`article-text.ts`,
  `articleId` on the run).
- A finding is tied to its place by its `quote`, searched in the **rendered**
  blocks (`locateBlockText` in `libs/ui/editor/src/lib/atoms/blockText.ts`:
  textareas and TipTap content under `[data-block-key]`, typographic
  differences ignored); without it, it sits at its block, and at the top of the
  article when that is gone too. Accepting a `replacement` needs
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
  lists them under `/editorial-assistant/rules`. «Künftig ignorieren» calls
  `draftEditorialAgentRule(findingId)` (`rule-draft.ts`), which only words a
  rule; a person saves it.
- House rules: a second `EditorialAgent` row (`key = 'house-rules'`, own prompt
  and provider) reads the published articles once and suggests rules
  (`house-rule-run.service.ts`, `house-rules.ts`). It is expensive, so it only
  ever starts by hand; do not add a cron or a hook on publish. It reads batches
  of 12 and stores the observations per batch, so a stopped or interrupted run
  resumes without paying twice. Up to 200 own articles are all read; beyond that
  `article-selection.ts` picks 200 of the last two years, balanced by tag,
  author, kicker, quarter and length. The estimate uses the same selection, so
  it must stay deterministic. How many articles support a rule is counted in
  code, never taken from the model. Suggestions are `EditorialAgentRule` rows
  with `proposed: true`; `decideEditorialAgentRules` accepts or declines them,
  and a declined one stays (switched off) so it is not suggested again. The
  style sub-agent measures the text by these rules instead of by sample
  articles.
- Permissions: `CanGetEditorialAgent`, `CanUpdateEditorialAgent`,
  `CanRunEditorialAgent` (admin and editor by default).
