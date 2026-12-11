---
title: Failed renewal message repeats at a set interval
lead: In a subscription flow, you can now set how often the "Renewal failed" message goes out again, separately for email and letter. Letters about a failed renewal now go out once per invoice unless you set otherwise.
actionRequired: false
---

When an automatic charge for a renewal fails, it is tried again every night. Until now the "Renewal failed" message went out after every failed attempt.

On the "Renewal failed" step of a flow you now choose, for each delivery channel, between "Once only" and "Repeat every … days".

- **Email** stays as it was: every day, until you change it.
- **Letter** is now sent once per invoice. Set a number of days on the step if you want it repeated.

The charge itself is still tried every night.

The step also tells you whom it can reach. The message only goes out for payment methods whose payment provider has "Off-Session Payments" switched on (Integrations). For all other payment methods, such as an invoice, nothing is charged automatically and the message is never sent. A flow with no such payment method shows a warning; a flow with both kinds lists them.
