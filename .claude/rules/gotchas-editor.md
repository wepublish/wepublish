---
paths:
  - "apps/editor/**"
  - "libs/*/editor/**"
  - "libs/ui/**"
  - "libs/form/**"
---

# Gotchas — editor

Load-bearing constraints that only matter when working on the editor. Same house style as [gotchas.md](../docs/gotchas.md); add new entries for these paths here.

### ⚠️ A feature built only in the editor does not exist for AI applications

They use the CMS through `/mcp`, with GraphQL alone. Checks, defaults and
sequences of calls belong in the API, with descriptions on the schema: see
"A new feature must work over MCP" in [gotchas-api.md](gotchas-api.md).

---

### ⚠️ Express 5 has no bare `*` route

[apps/editor/src/server-app.ts](../../apps/editor/src/server-app.ts) serves
static assets through an unmounted `express.static` and falls through to
`app.use(handleRequest(indexPath))` — neither call names a path.

The express 4 version used `app.get('*.*', …)` for assets and `app.use('*', …)`
for the SPA fallback. Under express 5 the editor host exits before it listens:
`PathError [TypeError]: Missing parameter name at index 1: *.*`.

path-to-regexp 8 requires every wildcard to be named (`/*splat`), and `'*.*'`
has no valid spelling at all — the "has a file extension" test it stood for is
not expressible as a path pattern. Routing by whether the file exists on disk
is, and `express.static` already calls `next()` when it does not.

**Load-bearing:** `index: false` on `express.static`. Without it `/` is served
as a raw `index.html` with the immutable cache header and without the injected
settings blob, so the editor boots with no `API_URL`.

Pinned by [apps/editor/src/server-app.spec.ts](../../apps/editor/src/server-app.spec.ts)

---

### ⚠️ The editor's `refetchOn` config does nothing; a refocus reload is `AuthProvider`

[setup.tsx](../../libs/editor/api/src/lib/setup.tsx) sets
`defaultOptions.watchQuery.refetchOn = false`. It
type-checks and has no effect: Apollo Client 4 only reads `refetchOn` when the
client is built with a `refetchEventManager`, and nothing in this repo
constructs one, so Apollo never refetches on focus in the first place.

What did reload the whole editor on refocus was
[authContext.tsx](../../libs/ui/editor/src/lib/authContext.tsx): it re-checks
the session on every `usePageVisibility()` change and used to render `null`
while `loading`. Apollo Client 4 flipped the `notifyOnNetworkStatusChange`
default from `false` to `true` (verified in `QueryManager.js`, @apollo/client
4.3.1, 2026-10-08), so from AC4 on a `refetch()` sets `loading: true` — the
provider returned `null`, unmounted the editor, and every remounted query
re-ran under the `network-only` default.

**Load-bearing:** `loading && !data` (not `loading`) in the provider's return,
and the `if (!isPageActive) return` guard, which keeps the tab _losing_ focus
from triggering the same round trip.

Pinned by [authContext.spec.tsx](../../libs/ui/editor/src/lib/authContext.spec.tsx).

---

### ⚠️ A backtick inside a CSS comment ends the Emotion template literal

A `/* … */` comment inside a styled template is still _inside a JavaScript
template literal_, so a backtick in it closes the string. Writing

```
  /* The channel var rather than `alpha()`, so the tint follows the scheme. */
```

inside `styled.span\`…\``produced`TS1005: ',' expected` three lines later
(`userSubscriptionsList.tsx:185`), pointing at code that was perfectly fine —
the parse had already gone off the rails at the backtick.

The obvious alternative — escaping it as `` \` `` — works for the compiler but
puts a stray backslash in the emitted CSS comment. Just write the name without
backticks: `alpha()`, not `` `alpha()` ``.

**Load-bearing:** nothing enforces this; `tsc` reports it as a syntax error in
the wrong place, which is what makes it expensive. Nothing guards this — a
regression here is caught by the build, but the message will mislead you.

---

### ⚠️ A `!` non-null assertion inside a handler can crash the page under the React Compiler

`apps/editor` compiles with `babel-plugin-react-compiler`. The compiler reads
values out of a handler to decide what to memoise, so

```tsx
const [articleToImport, setArticleToImport] = useState<{articleId: string}>()
…
<Button onClick={() => importPeerArticle({
  variables: { articleId: articleToImport!.articleId },
})} />
```

dereferenced `articleToImport` **during render**, while the dialog was closed
and the state was `undefined`. `/articles/peer` rendered a blank editor with
`Cannot read properties of undefined (reading 'articleId')` — and because the
element is built eagerly, it happened even though the dialog had `open={false}`
and the handler had never run.

The obvious alternative — leaving the `!` because "TypeScript is happy and the
handler only runs when it is set" — is exactly the assumption the compiler does
not share. Guard instead:

```tsx
onClick={() => {
  if (!articleToImport) return
  …
}}
```

`@typescript-eslint/no-non-null-assertion` warns on these; under the compiler
the warnings on optional _state_ are worth treating as errors.

**Load-bearing:** `RouteErrorBoundary` in `apps/editor/src/app/app.tsx` is what
makes this class of bug visible at all — without it React unmounts the tree and
Sentry swallows the message, leaving a blank page and an empty console. Pinned
by `routeErrorBoundary.spec.tsx`.

---

### ⚠️ `watch('x')` is read once under the React Compiler — use `useWatch`

react-hook-form's `watch` is a function with a stable identity, so the compiler
memoises the call against it:

```js
// what the compiler emits for `const a = watch('alpha')`
if ($[0] !== watch) {
  t0 = watch('alpha'); // never re-runs: `watch` never changes
  $[0] = watch;
  $[1] = t0;
} else {
  t0 = $[1];
}
```

The field is read on the first render and never again. On screen that is a
member plan whose pricing panel stays on "enable a payment interval first"
after one is enabled, and an analytics toggle whose id field never appears.
Nothing throws, so it reads as a layout bug rather than a stale read.

`useWatch({ control, name })` is a hook: it subscribes, and the compiler leaves
it alone. Every editor read is one (`grep "[^e]watch("` under `apps/editor` and
the editor libs comes back empty). Where a hook cannot go — a `map` over
settings, `bypasses.${index}.token` — subscribe to the parent once with
`useWatch({ control })` or `useWatch({control, name: 'bypasses'})` and index
into the result.

This is also why components taking `watch` were quietly _skipped_ by the
compiler before ("Compilation Skipped: Use of incompatible library"); removing
`watch` lets it compile them, which can surface fresh `set-state-in-effect`
errors in code that was never checked.

Two siblings, linted in `libs/form/*`: spreading RHF's form object
(`{ ...form, extra }` is memoised on `form`, whose `formState` RHF swaps every
render, so `isLoading` stays `true`) and reading `useFormContext().formState`
(frozen at its first value) — use the `useSchemaForm` handle and
`useFormState`/`useFormStatus` ([libs/form/README.md](../../libs/form/README.md#react-compiler-rules)).

---

### ⚠️ The compiler turns a hoisted inner function into a `const`

A function declaration inside a hook callback that another inner function
closes over is emitted as `const clampPoint = function clampPoint(…)`, while
the call site above it stays where it was:

```js
t1 = () => {
  setTransform(point);                    // ← runs first
  const clampPoint = function clampPoint(p) { … };   // ← no longer hoisted
  function setTransform(p) { return clampPoint(p); }
};
```

`libs/ui/editor/src/lib/atoms/draggable.tsx` did exactly this and the image
edit panel died with `Cannot access 'clampPoint' before initialization` — the
focal-point picker, so every image drawer in the editor. Declare helpers above
their first call inside effects; JavaScript's hoisting is not a guarantee once
the compiler has been through.

---

### ⚠️ `useSeededState` compares with `Object.is`, and that is load-bearing

`NaN !== NaN`, so a plain `!==` sees a new value every render and seeds
forever — "Too many re-renders" from inside `CurrencyInput`. An amount derived
from a form whose async `defaultValues` has not resolved (`monthlyAmount *
months` where `monthlyAmount` is still `undefined`) is exactly that. Pinned by
a case in `use-seeded-state.spec.tsx`.

The same render guards the cure: a view with async `defaultValues` should
return nothing until `formState.isLoading` clears.

Don't reach for the hook in new code at all — see code-style.md. It is kept
for the views that still use it.

---

### ⚠️ `DataTable`'s body memo must depend on the columns

`libs/ui/editor/src/lib/listView/data-table.tsx` memoises the rendered rows so
that dragging a column — which updates sizing state on every mousemove — does
not re-render every cell. The deps have to include `columnDefs`: a cell may
draw from something outside its row (a second query's answer), and that reaches
the table as a new `columns` array while `rows` keeps its identity.

Left out, the import-events list never redrew its "imported" buttons when the
ids query landed, which read as a flaky test rather than a bug. A drag is
unaffected by the extra dep, because the sizing state is the table's own and
leaves the caller's `columns` untouched.

---

### ⚠️ A form group has to space itself — the theme gives controls no margin

`MuiFormControl` is `margin: 'none'` in the editor theme (see the comment
there for why dense did not suit). rsuite's `<Form fluid>` spaced its controls
for you, and the codemod turned it into `<Stack sx={{ width: '100%' }}>`,
which does not. With no margin and no gap the fields sit flush and the second
field's floating label lands _on the border of the first_ — visible on the
crowdfunding form, the poll editor, the article metadata panel and the
settings page.

So every form group carries `spacing={3}`. When a group spaces itself, a child carrying
`sx={{ marginBottom: 3 }}` is the old manual spacing and doubles the gap —
63 of those came out with the fix.

New groups should use `FormFields` from `@wepublish/ui/editor` instead; the
`Stack` form is what the migration left behind.

---

### ⚠️ A row tint has to be a background _image_, not a background colour

The list row states (`approved`, `pending-approval`, `rejected`, …) are
7-12% alphas defined in `editorGlobalStyles.tsx`. Painted as
`background-color` on `.MuiTableCell-root`, they beat the pinned column's own
`background-color` on specificity (two classes vs one class and an attribute)
— so the pinned Actions column became translucent and the rows scrolling
underneath showed straight through it on a narrow viewport.

As `background-image: linear-gradient(tint, tint)` the tint layers _over_ the
cell's own background instead of replacing it: a pinned cell keeps its opaque
`background.paper` underneath and comes out the same colour as its neighbours.
Anything else pinned in a tinted row needs the same treatment.

---

### ⚠️ `useLocalStorage` broadcasts to every hook on the page

`set` in `libs/ui/src/lib/hooks/use-local-storage.ts` ends with
`window.dispatchEvent(new StorageEvent('storage'))` so other hooks sharing the
same key stay in sync. The listener fires for _every_ mounted instance, whatever
key it holds, and each one re-reads its own entry and calls
`setValue(deserialize(item))` — a brand new object for an untouched value.

On the page list that meant hiding a column (a write to
`wepublish:editor:listColumns:pages`) handed `useListViewState('pages')` a new
`filter` identity, which re-ran `useEffect(() => refetch(…), [filter, …])` and
blanked the rows while the query came back. The article list had no such effect,
which is why only one of the two flickered.

**Load-bearing:** the `item === storedRaw.current` early return in the listener.
Without it any `useLocalStorage` write re-renders every other consumer in the
app. The redundant `refetch` effect is gone from `pageList` as well — `useQuery`
already refetches when its variables change.

Pinned by `apps/editor/src/app/routes/pages/pageList.spec.tsx` ("does not
refetch when a column is hidden"), which seeds the stored list state first: with
nothing in storage the hook falls back to a stable default and the bug cannot
reproduce.

---

### ⚠️ `theme.palette` is the light scheme, frozen

The editor builds one theme with both colour schemes and `cssVariables`, so
the live colours live in `theme.vars.palette.*` (which compile to
`var(--mui-palette-…)` and follow `data-mui-color-scheme`). `theme.palette.*`
is whatever the light scheme was at `createTheme` time — it never changes with
the toggle.

A styled component that reads `theme.palette.background.paper` therefore paints
white in dark mode: the dashboard's "Customize dashboard" dialog had white rows
with grey-on-white labels until its five reads were switched to `theme.vars`.
Exceptions are deliberate: `analyticsIntegrationForm` passes
`theme.palette.success.light` through `lighten()` — a colour _function_ cannot
take a CSS variable — and pairs it with an explicit
`[data-mui-color-scheme='dark'] &` branch.

**Load-bearing:** `theme.vars.` in every styled rule that names a palette
colour. A grep for `theme.palette.` outside a dark-mode branch is the check.

Pinned by `apps/editor/src/app/routes/dashboard/dashboardConfig.spec.tsx`,
which reads the _emitted_ rule rather than the computed value — jsdom resolves
`var(--mui-palette-background-paper, #fff)` to the light fallback baked into
it, so `getComputedStyle` cannot tell the two apart.

---

### ⚠️ Prisma 7 with the pg adapter names the unique index, not the fields

The API sends ``Unique constraint failed on the constraint: `consents_slug_key` ``, which `humanizeError`'s `fields: (…)` regex misses; match it with `uniqueConstraint(...)` from `@wepublish/form/editor` (pinned by `libs/form/editor/src/lib/view/unique-constraint.spec.ts`).

---

### ⚠️ A long editor page must opt out of shrinking, or its tables and cards scroll inside themselves

The editor shell (`apps/editor/src/app/base.tsx`) is `100vh` with the content
frame as a flex column that scrolls (`flex: 1 1 auto; overflow-y: auto`). A
page that returns a fragment hands every top-level block to that column as a
flex item. A block with its own overflow, which MUI's `TableContainer`
(`overflow-x: auto`) and `Card` (`overflow: hidden`) both set, gets
`min-height: 0` and shrinks: the table grows a vertical scrollbar and the card
clips its content, while the page itself does not scroll.

Seen on the delivery suggestions page on 2026-10-19: the audience filter card
was cut off and the suggestions table scrolled on its own.

Wrapping the page in `<div style={{ flexShrink: 0 }}>` keeps it one
non-shrinking block, so the frame scrolls it as a whole. `mail-send-page.tsx`,
`mail-template-edit.tsx` and `mail-log-list.tsx` do this already; list pages
built on `TableWrapper` + `fillHeight` want the opposite and must not.

**Load-bearing:** the wrapper div in `delivery-channel-page.tsx` (its views
render inside it and must not add one of their own) and the three pages above.

Nothing guards this — a regression here is silent until someone resizes the
window.

---

### ⚠️ Apollo Client 4's `useLazyQuery` ignores `onCompleted` / `onError` without a type error

The editor runs `@apollo/client` 4. Its lazy queries no longer call
`onCompleted` or `onError`, yet passing them still typechecks. A download
written as `useLazyQuery(Doc, { onCompleted: data => download(data) })` runs
the query and then does nothing (2026-11-08: the print-issue «CSV
herunterladen» buttons; the API answered correctly the whole time).

Await the trigger instead: it resolves with `{ data }` and rejects on an
error, as `libs/ui/editor/src/lib/panel/exportSubscriptions.tsx` and
`libs/print-issue/editor/src/lib/print-issue-list-view.tsx` do. A spec that mocks
`useLazyQuery` must not call `onCompleted` either, or it hides the bug.

Pinned by `libs/print-issue/editor/src/lib/print-issue-list-view.spec.tsx`
(«lists the draft with its options, CSV, edit, delivered and delete, and the merged list»).

---

### ⚠️ A secret form field must carry `.meta({ secret: true })`

Collaborative forms sync every leaf of the form's zod schema to everyone in the
room. `formLeafPaths` skips only paths marked `.meta({ secret: true })`, so a
new password or API-key field without it is broadcast in plain text to every
peer's browser. A field whose name contains password, secret, token, apiKey,
privateKey or credential makes `formLeafPaths` throw until it says
`secret: true` or `secret: false`; `apps/editor/src/app/routes/form-schemas.spec.ts`
runs it over every `*.schema.ts` of the editor and its libs, so CI catches it
before a form does.

---

### ⚠️ Editor specs run under the React Compiler: re-rendering the root reaches no memoised child

`apps/editor/vitest.config.ts` sets `reactCompiler: true`. A spec that changes
what a mocked `useQuery` returns and then calls RTL's `rerender()` re-renders
only the root: the compiler memoised `<Child prop={sameObject}/>`, so the child
whose `useQuery` should see the new answer never runs again. A mock written as a
`use…` hook is compiled too, and memoises `store.get(document)` by `document`.

Make the mock re-render its caller the way Apollo does: read the answer as the
snapshot of `useSyncExternalStore` and notify inside `act()`. Pinned by
`mailchimpSyncIntegrationForm.spec.tsx` (`useStoredAnswer`).

---

### Every failed query shows an error snackbar

`queryErrorLink` (`libs/editor/api/src/lib/query-errors.ts`) shows one for
every failed query. A query that shows its own failure quietly, such as a poll,
passes `context: { quiet: true }`.

---

### ⚠️ Article and page saves go one after the other, each on the revision the last one returned

The editor sends `baseRevisionId` with `updateArticle`/`updatePage`; the API
answers a conflict (HTTP 409 as `extensions.status`, the code stays
`INTERNAL_SERVER_ERROR`) when somebody saved meanwhile, and the editor shows
`RevisionConflictDialog`. `useSavesInTurn` (`apps/editor/src/app/revisionConflict.tsx`)
queues save, autosave and publish so the second one sends the revision the
first returned; started side by side, the autosave would refuse the person's
own save. Call `handleSave()` from an arrow: `onClick={handleSave}` passes the
click event as `overwrite` and skips the check.

Pinned by `articleEditor.spec.tsx` and `pageEditor.spec.tsx` («… what others
saved meanwhile»).
