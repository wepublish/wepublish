---
paths:
  - "libs/puck-content/**"
  - "apps/editor/src/app/routes/puck/**"
---

# Gotchas — Puck

Load-bearing constraints of the Puck page builder. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ A browser session in the Puck editor saves the document after 30s

Autosave is on by default (`useAutosaveEnabled`, localStorage key
`wepublish:editor:autosave`) and `usePuckAutosave` saves 30s after mount
whenever the document is dirty, so a Playwright audit of
`/puck/articles/edit/…` wrote a new revision of a real article. Set the key to
`'false'` in an init script (`context.addInitScript`), and insert test blocks
on `/puck/pages/create`, which never autosaves.

### ⚠️ Overrides of Puck's chrome need `.Puck` in the selector

Puck's CSS modules load after Emotion's global styles, so a
`[class*='_ViewportControls-actionsInner_']` rule loses to Puck's own
single-class rule and only the properties Puck never sets apply. Scope global
overrides under Puck's stable root class (`.Puck [class*='_…_']`), as
`viewport-selection.styles.ts` and `field-tabs.styles.ts` do.

### ⚠️ `usePuck` misses a `setUi` dispatched while Puck mounts

`createUsePuck()` reads a mirror store that `<Puck>` subscribes to in its own
(parent) effect, after the plugins' mount effects ran. A dispatch from a mount
effect changes Puck's layout but every `usePuck` reader keeps the old value
until the next change. `sidebar-layout.component.tsx` waits one animation
frame before it corrects the sidebars.

### ⚠️ Inline-edited text props are React nodes in the Puck editor

While editing, Puck hands every `contentEditable` text prop (`title`, `quote`,
`linkText`, …) to the component as an editable element. A block that calls
`.trim()` or `.length` on one, or builds a string from it, works on the website
and breaks only in the canvas. Render them as children, nothing else. Pinned by
"passes contentEditable nodes through" in `editor-render.spec.tsx`.

### ⚠️ A MUI dialog opened from the Puck action bar renders unstyled

The action bar lives in the canvas iframe's React tree, so its Emotion cache
writes into the iframe while MUI portals the dialog into the host `body`: the
dialog shows up as bare HTML at the bottom of the page. Keep the dialog in a
host-side `overrides.puck` provider and let the action only request it (see
`saved-blocks.provider.component.tsx`).

### ⚠️ A block hidden on a breakpoint keeps its grid cell in the Puck canvas only

Puck's drag wrapper is the grid item there; the website collapses the cell.

### ⚠️ Specs of generated Puck blocks need `act`, and one warning shows once per file

The website renders `kind: generated` blocks behind `React.lazy` and `use()`,
so a plain `render()` can stay suspended forever: render inside
`await act(async () => render(ui))`. React prints "Cannot update a component
while rendering a different component" only once per test file, so "never
updates another component…" must stay the first test in
`generated-block.spec.tsx`. A component that suspended on `use()` must call it
again when React replays it (React keeps the first promise and drops a new
one), or React logs "did not call use() when it finished".

### ⚠️ `--exclude-task-dependencies` builds against stale `dist/` API clients

`@nx/js:tsc` resolves a buildable dependency from its `dist/` output when one
exists, so after `pnpm run generate-api` a
`nx build puck-content-website --exclude-task-dependencies` still type-checks
against the old `dist/libs/website/api` and reports the previous GraphQL
shape. Rebuild `website-api` and `editor-api` first (same flag), then the
puck libs.

### ⚠️ The two codegen targets emit different enums

`@wepublish/editor/api` and `@wepublish/website/api` each generate their own
enums (`PuckDatasourceType`, `PuckBlockKind`, …): the same strings, but neither
is assignable to the other. The Puck editor saves through the first and asks
for canvas data through the second, so values cross between them. The website
lib takes `GraphQLShape<T>` (enums as string literals, nulls allowed), the
editor maps with `enumMember` (`document/graphql-values.ts`); a cast would hide
real drift. Pinned by `preview-input.spec.ts` and the type tests in
`styling-to-css.spec.ts`.

### ⚠️ Apollo must not normalise `PuckBlock`

Block ids are unique only within a revision: duplicating a page copies them,
the latest and published revisions share them, and `data` depends on the page
around the block. Normalised by `id`, one revision's blocks overwrite
another's in the cache, so both clients set `PuckBlock: {keyFields: false}`
(`client.tsx`, `setup.tsx`). Pinned by "keeps puck blocks apart that share an
id across revisions" in `client.spec.ts` and `setup.spec.ts`.

### ⚠️ Puck collaboration flattens the document; slots and rich text live apart

`libs/puck-content/editor/src/lib/collab/` syncs Puck `Data` through the
form collab server (room `<resource>:<id>`, resources in
`libs/permissions/src/lib/collab-resources.ts`). The Y doc holds one JSON
record per block in `blocks` (last writer wins per block), one `Y.Array` of
child ids per slot in `zones` keyed like Puck's zones (`id:content`,
`id:items[0].content`, root `root:default-zone`), and every rich-text prop as
a `Y.XmlFragment` in `shared` under `<block id>:<prop path>`. A slot is any
non-empty array of `{type, props: {id}}`, rich text any `{type: 'doc'}`, so
a new block or field type needs no registration. Local pushes diff against
the last synced state, never against the room, or they delete blocks a peer
added meanwhile. Remote data waits while the local user drags. Create routes
pass no `collab`, and a restore rejoins with `reset: true` so the restored
revision replaces the room.

### ⚠️ The Puck AI fetches images server-side; keep the address guard on every hop

`PuckAiController` (`libs/puck-content/api`) passes Puck Cloud the website
theme and fonts on every request (`puck-ai-context.ts`) and two server-side
tools: `searchImages` and, for users with `CanCreateImage`, `uploadImageFromUrl`.
The model picks that URL, partly from text it read, so `downloadImage`
(`puck-ai-image-url.ts`) only fetches http(s), resolves the host and refuses
private, loopback and link-local addresses, follows redirects by hand and
checks every hop, and accepts only `image/*` up to 15 MB. Do not swap it for
`ImageFetcherService`, which follows redirects unchecked. DNS rebinding between
the check and the fetch is not covered.
