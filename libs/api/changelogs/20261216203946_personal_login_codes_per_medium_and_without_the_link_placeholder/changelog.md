---
title: Personal login codes, per medium and without the link placeholder
lead: Personal login codes for letters and emails are now enabled per medium by We.Publish, and the placeholder for the ready-made login link is gone. Use the login code placeholder instead.
actionRequired: false
---

**If your medium does not use personal login codes**, nothing changes in what you send. The login code settings under **Settings → Login** and the login code placeholders in the message templates are no longer shown. Contact We.Publish if you would like to use login codes.

**If your medium uses personal login codes:**

- The placeholder `{{purl}}` no longer exists. A template or attached document that still contains it sends an empty space in its place. Replace it with the address of your website followed by `/code/{{purlCode}}`, for example `www.example.ch/code/{{purlCode}}`. The placeholders `{{purlCode}}` and `{{purlQr}}` work as before.
- A manual send warns you when a template still contains `{{purl}}`. Automated messages are not checked, so please look through their templates yourself.
- The preview and the test mail of a template now show a sample code whose QR code leads to your own website. While login codes are switched off in the settings, both stay empty in the preview, as they would in the message.
- On a user's page, a newly issued login code is shown as the code only, without a link.
