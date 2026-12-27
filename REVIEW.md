# Review instructions

Besides looking for bugs, check every change against the security rules below.

## Look hardest at

Login, sessions, permissions, payment, subscriptions, personal data, migrations,
API, caching, deployment, and who can see unpublished articles. For those, open
the changed files and the code that calls them, and read the files in
`.claude/rules` that cover them. Look for missing permission checks, leaked
data, wrong amounts or dates, lost or overwritten data, races, unhandled errors,
broken callers and missing tests.

## Everything new works over MCP too

AI applications steer the CMS through `/mcp` with GraphQL alone
(`libs/mcp/api`, rules in `.claude/rules/mcp.md`). For every change to GraphQL
or to what the editor does, check:

- The logic is in the API. A default, check, calculation or sequence of calls
  that only the editor does is missing over MCP: report it and name the resolver
  or service that should do it.
- Every new type, field, argument, enum value and mutation has a description:
  what it does, units, and what happens when a field is left out. A list or JSON
  that replaces the whole value says so.
- A patch input built with `PartialType` passes `{ omitDefaultValues: true }`,
  or a left-out field is saved as its default.
- A new mutation has the right level (`libs/mcp/api/src/lib/graphql/denylist.ts`,
  `WRITE_MUTATIONS` in `schema-filter.spec.ts`). Money, paid content, consents,
  deliveries, accounts and rights, mails to many people, settings and code on
  the site go into `RISKY_FIELDS`; what hands out access or acts as a reader in
  the person's name into `DENIED_FIELDS`.
- What can hold or find personal data is in `PERSONAL_FIELDS` or
  `PERSONAL_TYPES`; new lines in `privacy-surface.txt` cannot tell who someone
  is or what they wrote.
- `apps/api-example/schema-v2.graphql` is regenerated in the same change,
  otherwise the MCP checks never see it. A new line in `undescribed.txt` is a
  finding (describe the field instead), and so is one in `naming-removed.txt`
  unless the word there is a plain word, not the field.
- A common task that takes several calls or a read-modify-write gets an MCP tool
  or a reason why not, and a new or changed tool updates `docs/mcp/README.md`.

A personal field reachable in privacy mode, or a mutation at a lower level than
above, is Important and a security finding. A feature an AI cannot use, or will
use wrongly, is Important when it loses or overwrites data, otherwise a Nit, and
so is a missing description.

## Write each finding so it can be fixed

Say what goes wrong, when it happens, and the smallest change that fixes it.
Look in the code first, and name the function, guard or library from this repo
to use. Plain English, short sentences.

## Severity

- A change that breaks a security rule is Important.
- If it only weakens a defence and nobody can abuse it yet, it is a Nit.

## Security rules

Think like an attacker. Take each of these in turn: a stranger on the internet,
a logged-in reader, an editor with few rights, another tenant, and someone
holding a leaked database, backup or log. What can they read, change or stop
after this change that they should not? Open the changed files, the code that
calls them and the guards they rely on. Follow each suspicion until you can
confirm or drop it.

Hold every change against these rules:

- **Components:** our own services prove who they are to each other with
  public-key signatures (EdDSA, keys from the other side's JWKS), never with a
  shared secret. The algorithm is pinned, and issuer, audience and expiry are
  checked. An outside service that only offers API keys or HMAC is fine.
- **Storage:** no token, key or password is kept, logged, committed or put in a
  URL in plain text. What is only compared is hashed, what has to be sent on is
  encrypted.
- **Responses:** no endpoint returns a session token, API key, one-time code or
  its seed, password hash, provider credential or other secret, not even to an
  admin. The one exception is handing a new secret to its owner once: at login,
  or when it is created.
- **Hashing:** passwords and anything else a person could guess use argon2id.
  SHA-256 is enough for long random tokens and cache keys; MD5 and SHA-1 only
  where an outside service demands them. Secrets are compared in constant time.
- **Randomness:** tokens, codes, passwords, keys, salts and IDs that must not be
  guessed come from node's crypto (randomBytes, randomInt, randomUUID),
  getRandomValues or nanoid, with at least 128 bits unless tries are limited.
  Never from Math.random, nanoid/non-secure, a time, a counter, a hash of known
  data, or a UUID version that contains the time. Harmless uses such as
  shuffling images are fine.
- **Libraries:** security work uses the right, maintained library and the way it
  is meant to be used: node's crypto, jose for tokens, @node-rs/argon2 for
  passwords, otpauth for one-time codes. No home-made encryption, signing, token
  parsing or HTML cleaning, no abandoned package, no outdated method (ECB, DES,
  RC4, a fixed or reused IV, encryption without an integrity check), and no
  token that is decoded but not verified.
- **Disclosure:** errors, answers, logs and timing do not give away stack
  traces, versions, internal addresses, or whether an account exists.
- **Network:** a URL, host or redirect that a user can influence never reaches
  internal addresses, and the answer does not tell which hosts or ports are
  open.
- **Access:** every endpoint checks the permission and that the record belongs
  to the caller. Unpublished content and personal data reach only those who may
  see them. If a check fails or breaks, the answer is no.
- **Input:** the server validates it, and it never ends up unescaped in SQL,
  HTML, a shell, a template, a header or a file path.
- **Sessions:** they expire, can be revoked and end when the password changes.
  Logins and codes allow only a few tries, and codes work once. Other sites
  cannot trigger changes for a logged-in user.
- **Supply chain:** new packages, actions and images come from a trusted source
  with a fixed version, services get only the rights they need, and TLS checks
  stay on.
- **Confidentiality:** personal data is collected, kept and shared only as far
  as the feature needs it.
- **Integrity:** incoming webhooks are verified, a replay changes nothing, and a
  write never stops half way.
- **Availability:** no request can use up memory, CPU, connections or money
  (mails, letters, AI calls), and a slow or broken outside service does not take
  us down.
