---
title: An editorial agent reviews your articles
lead: A new button in the article editor has an AI review the article from several points of view and marks its findings directly on the blocks. You decide which AI service answers and what each reviewer looks for.
actionRequired: false
---

- **Review an article:** open an article and click **Review** in the
  header. Several sub-agents read the article at the same time and report
  their findings in a side panel. Blocks with findings get a coloured bar and
  a badge; a click on the badge shows the findings for that block. Tick
  **Done** once you have dealt with a finding; it then disappears. **Show
  done** in the filter brings it back.
- **Feedback at a glance:** the side panel opens with feedback to the author in
  at most four sentences. Every finding is rated from 0 to 100% by
  relevance, the most relevant first. Only about the more relevant half is
  shown at first; move the slider to see more or fewer, or pick single
  sub-agents in the filter. The marks in the text follow the filter.
- **Straight to the passage:** click a finding (or **Show in text**) and the
  editor scrolls to the quoted passage and marks it. On a wide screen the
  panel stays open next to the article; on a narrower one it closes so you can
  see the passage. Press Escape to remove the mark.
- **Accept a suggestion:** when a finding comes with a concrete wording,
  **Accept** puts it into the text in place of the quoted passage and ticks
  the finding off. **Undo** in the confirmation takes it back. If the passage
  occurs more than once, nothing is replaced and the editor marks the places
  instead.
- **Let the AI carry out a suggestion:** when a finding only describes what to
  change, **Apply with AI** writes the change into the text with one click. The
  changed passage is marked, and **Undo** takes the change back.
  When research or a decision is needed, the AI changes nothing and says what
  there is to do. Read the change before you publish.
- **Teach the agent:** **Ignore in future** on a finding turns it into a rule
  for all coming reviews, with a text you can adjust before saving. All rules
  are listed under **Articles → Editorial agent → Rules**, newest first, with
  who added or changed each one and when. You can edit a rule, switch it off
  or delete it there.
- **Points of view:** spelling and grammar, fact check, style of your medium
  and its authors (compared with your latest publications), the journalistic
  guidelines of the Swiss Press Council, and language. Three more are prepared
  but switched off: structure and headline, the reader's view, and legal
  risks.
- **Adjust the prompts:** under **Articles → Editorial agent** you edit the
  shared basic prompt and the prompt of every sub-agent, switch sub-agents on
  or off, and add your own. Administrators and editors have access by default;
  for other roles, grant the new permissions for the editorial agent.
- **Connect an AI service first:** the agent needs one integration under
  **Integrations → AI**. New there are **Claude (Anthropic)**, **OpenAI**,
  **Google Gemini** and **We.Assist**, the AI service of We.Publish. Enter the
  API key: the form checks it at once, says in plain words what is wrong, and
  lists the models you can choose from. For We.Assist, create the key on
  chat.wepublish.cloud under **Settings → Account → API Keys**, or use a
  gateway key from We.Publish.
- The findings are suggestions from an AI and can be wrong. For a review, the
  article text is sent to the AI service you selected.
