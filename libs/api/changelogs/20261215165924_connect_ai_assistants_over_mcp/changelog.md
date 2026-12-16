---
title: Connect AI assistants such as Open WebUI and Claude
lead: Under Settings → "MCP clients", admins can let AI assistants connect to this instance. Everyone signs in with their own account, and the assistant can do at most what that person may do in the editor.
actionRequired: false
---

- **On by default, reading only.** To switch MCP off for your instance, ask support.
- **Add a client** with a name, the redirect URI the assistant gives you and the most it may ever do. The page then shows the client ID, the secret (only once) and the MCP URL to enter in the assistant. Revoking a client ends all of its connections at once.
- **Sign-in and consent.** On first use the assistant opens the editor: you sign in, see which application wants to connect to which instance, choose what it may do, accept the risks and allow or deny. Only people who may sign in to the editor can connect. A connection ends after 30 days, or earlier when the password is changed, two-factor sign-in is reset or the account is deactivated.
- **Three levels, up to the client's limit.** "Read only" is the default. "Write (restricted)" may also change, publish and delete; only the most dangerous functions are blocked, which is no guarantee that nothing goes wrong. "Write (dangerous)" blocks nothing: the assistant may do everything you may do, including accounts, roles and access keys.
- **Not handed out** unless you choose "Write (dangerous)": keys, tokens and the credentials of payment, mail and other providers.
- **Audit log:** every change made this way is shown as "person via MCP «client»".
- Managing clients needs the new permission `CAN_MANAGE_MCP_CLIENTS`; the admin role has it.
