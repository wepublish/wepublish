---
title: Communication flows: one flow for all legacy subscriptions
lead: A flow for all member plans can now be limited to legacy subscriptions alone, without filling in payment method, term or auto renewal.
actionRequired: false
---

Available for media with legacy subscriptions switched on.

- **Enough on its own**: in a flow for all member plans, «Legacy subscriptions only» or «Without legacy subscriptions» now counts as a filled-in field. Until now at least one of payment method, term and auto renewal had to be filled in as well.
- **«All subscriptions» does not count**: a flow for all member plans with every field empty would take every subscription, like a second default flow, and is still refused.
- **No two flows for the same subscriptions**: a flow for legacy subscriptions only cannot stand next to another flow for all member plans that takes legacy subscriptions too. Set that one to «Without legacy subscriptions» first.
- **Criteria in full**: the «Applies to» column of the flow list no longer cuts long criteria off; they break onto more lines.
- Flows of a single member plan are unchanged: they need payment method, term and auto renewal.
