---
title: Webhooks tell other systems what happens here
lead: A webhook sends a signed message to another system when an article or page is published, a user signs up, or a subscription is created, paid or cancelled. Webhooks are switched on per medium.
actionRequired: false
---

Webhooks are switched on per medium; ask We.Publish if you want to use them.
Once they are on, you find them under **Settings → Webhooks**, if your role
may manage webhooks.

- **Set up a webhook** with the address of the receiving system and the events
  it should get. You are shown a signing secret once: the receiver needs it to
  check that a message really comes from you.
- **A webhook sends on your behalf.** It only gets events whose data you may
  read yourself, and it is paused if you lose that permission.
- **Messages carry ids, not personal data.** You can switch on name and email
  address per webhook. They then leave this system, so make sure you have an
  agreement with whoever runs the receiving system.
- **Nothing gets lost quietly.** Each message is sent once. Under
  **Deliveries** you see every message with the receiver's answer, and can
  send it again if the receiver did not accept it.
- **Events** lists everything a webhook can report, with an example.
- You can pause a webhook, send a test event and replace its signing secret;
  the old secret stays valid for 24 hours.
- **You get an email when a webhook stops sending**, because it was paused or
  switched off. Per webhook you can choose who else should get it.
