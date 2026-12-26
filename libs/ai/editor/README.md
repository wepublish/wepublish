# ai-editor

Editor UI of the editorial agent («Redigier-Agent»): an AI review of an article
from several points of view (sub-agents), with the findings shown on the blocks.

- `EditorialAgentList` is the configuration page (`/editorial-agent`): the
  sub-agents with their prompts, the newsroom's rules
  (`/editorial-agent/rules`), plus the drawers for the shared prompt and the
  AI integration that answers.
- `useEditorialAgentReview` drives a review inside a document editor. Its
  result feeds `EditorialAgentButton` (header button), `EditorialAgentPanel`
  (side panel: the feedback to the author, the filter and the findings by
  relevance) and `EditorialAgentAnnotations` (markers on
  the blocks of the `BlockList` it wraps, and the highlight of the passage a
  finding quotes). From a finding the user can jump to the passage, accept a
  suggested wording, let the AI carry out a suggestion, or turn the finding into a rule for future reviews.

The filter (`filterFindings` in `review.ts`) applies to the panel, the block
markers and the badge alike. Until the user moves it, `defaultRelevance` picks
the threshold that shows about half of the findings.

The API side and the providers are described in
[external-ai.md](../../../.claude/rules/external-ai.md).

Run the specs with `pnpm nx test ai-editor`.
