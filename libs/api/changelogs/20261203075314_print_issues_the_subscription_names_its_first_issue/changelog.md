---
title: Print issues: the subscription names its first issue
lead: A subscription now stores the printed issue it starts with, and the subscription list and the subscription itself show it, e.g. «#118», instead of a day.
actionRequired: false
---

Available for media with the print export switched on.

- **Subscription list**: the new column «First printed issue» names the issue each subscription starts with. «after #118» means the subscription starts with the issue following #118, which you haven't created yet. Empty means no choice: every issue from the subscription start.
- **Export**: the CSV and Excel export of the subscription list has the same information in the new last column `firstPrintIssue`, e.g. «#118» or «after #118».
- **In the subscription**: «First printed issue» is now a list of your issues instead of a date. Staff who may not see the print issues see the issue but cannot change it.
- **Correcting a ship day is safe**: the subscription used to store a day, so moving an issue's ship day could change which issue a subscription started with. It now stores the issue itself and follows it. Existing subscriptions were converted: a day stood for the first issue shipped on or after it.
- **Deleting an issue**: an issue that subscriptions start with cannot be deleted. Choose another first issue for those subscriptions first.
