# ai-editor

Editor UI of the editorial assistant («Redigier-Assistent»): an AI review of an article
from several points of view (sub-agents in the code, «Fachassistenten» in the
UI), with the findings shown on the blocks.

- `EditorialAgentList` is the configuration page (`/editorial-assistant`): the
  sub-agents with their prompts, the newsroom's rules
  (`/editorial-assistant/rules`), plus the drawers for the shared prompt and the
  AI integration that answers. `HouseRulesPanel` on the rules page lets an
  assistant derive rules from the published articles; what it suggests waits in
  `HouseRuleProposals` until someone accepts it.
- `useArticleReviewStates` and `ArticleReviewStatus`: the column of the article
  list that shows the state of the latest review and starts or stops one.
- `useEditorialAgentReview` drives a review inside a document editor. Its
  result feeds `EditorialAgentButton` (header button with the
  `EditorialAgentOverview`: the feedback in short and in depth, and the filter)
  and `EditorialAgentComments` (wraps the `BlockList`: an icon next to every
  passage a finding quotes, and one card for the open finding). From the card
  the user can accept a suggested wording, let the AI carry out a suggestion,
  tick the finding off, turn it into a rule for future reviews (worded by the AI,
  saved by the user), or go on to the
  next one.

The filter (`filterFindings` in `review.ts`) applies to the comments and the
badge on the button alike. Until the user moves it, `defaultRelevance` picks
the threshold that shows about half of the findings.

The API side and the providers are described in
[external-ai.md](../../../.claude/rules/external-ai.md).

Run the specs with `pnpm nx test ai-editor`.
