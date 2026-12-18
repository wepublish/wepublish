---
title: Connect AI assistants such as Open WebUI and Claude
lead: Under Settings → "MCP clients", admins can let AI assistants connect to this instance. Everyone signs in with their own account, and the assistant sees only what that person may see in the editor.
actionRequired: false
---

- **Off until switched on.** We.Publish switches MCP on per instance; until then the page says it is off. Ask support if you want to use it.
- **Add a client** with a name and the redirect URI the assistant gives you. The page then shows the client ID, the secret (only once) and the MCP URL to enter in the assistant. Revoking a client ends all of its connections at once.
- **Sign-in and consent.** On first use the assistant opens the editor: you sign in and see which application asks for which rights on which instance, then allow or deny. Only people who may sign in to the editor can connect. A connection ends after 30 days, or earlier when the password is changed, two-factor sign-in is reset or the account is deactivated.
- **Reading, and changing only where switched on.** An assistant can read. Changing data is a separate switch per instance; only then does the consent page list "Change data".
- **Never handed out:** passwords, keys, tokens and the credentials of payment, mail and other providers.
- **Audit log:** every change made this way is shown as "person via MCP «client»".
- Managing clients needs the new permission `CAN_MANAGE_MCP_CLIENTS`; the admin role has it.
