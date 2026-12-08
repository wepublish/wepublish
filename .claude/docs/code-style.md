# Code Style

Source code formatting and linting should follow the existing conventions in the
codebase.

- Always use curly braces around conditional blocks, even for single statements.
- Never add comments **unless** they are needed for the linter or to bypass the
  Typescript compiler.
- Never run prettier as it's run by a commit hook.

Prettier config (`.prettierrc`): 80 cols, semicolons, single quotes, `es5`
trailing commas, `arrowParens: avoid`, one JSX attribute per line.

## Typescript

- Prefer `unknown` over `any`
- Always use `@ts-expect-error` over `@ts-ignore`
- Import across projects via `@wepublish/*` aliases, never deep relative paths —
  `@nx/enforce-module-boundaries` is an ESLint **error**.
- Unused imports are an error (`unused-imports/no-unused-imports`). Unused
  *arguments* and caught errors are allowed.

## Emotion

Styling rules for `.tsx` files live in [emotion.md](../rules/emotion.md), loaded when you touch one.

## React

- Avoid using `useEffect` when it can be solved otherwise. Reference
  [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect)
  if unsure.
- Website components are built through the **Website Builder** — get shared
  components from `useWebsiteBuilder()` rather than importing them directly, so
  tenants can override them.
- Every new website component needs a spec; see [testing.md](testing.md).
- Forms use React Hook Form with Zod — editor forms through
  `@wepublish/form/editor` (its own resolver), older ones with `zodResolver`.
  Icons come from React Icons.
  User-facing strings go through react-i18next — never hardcode copy; see
  [Translations](#translations).

### Puck content

`libs/puck-content/website` renders Puck documents without Puck;
`libs/puck-content/editor` holds everything Puck (configs, fields, edit mode,
save/load). The editor lib imports the website lib, never the reverse: the
website lib's `eslint.config.mjs` bans `@puckeditor/*` and the editor libs, and
lets only `generated/generated-block.component.tsx` import Puck, to hand
AI-generated blocks to Puck's `<Render>`. Only
`generated/generated-blocks.component.tsx` loads that module, via `React.lazy`;
a static import from any other website file bundles Puck into every tenant,
and only `puck-blocks-renderer.lazy.spec.tsx` catches it. Details are in both
READMEs.

- A block is a `PuckBlockComponent` in its group's `<group>.registry.ts`. It
  gets `{id, props, data, slots, styling, visibility, className}` and renders
  one root element that takes `className`, or `null`; a Fragment root breaks
  grid placement.
- It never reads editor state (`puck`, `isEditing`, datasources, `locked`), and
  its records come from `data`, never from a query in the component.
- Slots are components: call `getSlot(slots, 'content')({ className })`.
  Assigning one to a capitalised const fails lint ("Cannot create components
  during render").
- Edit-mode behaviour lives in the editor config, `render: editorRender(XRender,
  {inline, minEmptyHeight, editingProps, useExtra, decorate})`: refs and
  `onSubmit` arrive as `Extra`, editor warnings come from `decorate`.
- Factories (`builderBlock`, `plainBlock`, `editorRender`) live in `.ts`;
  `.tsx` files export components only.
- A new editor block carries its Blocks-panel metadata in its own
  `<block>.config.ts`, next to `label`: `icon`, `category`, `group` (only for
  the "inside a teaser/form" parts), `order` (position within its category or
  group) and `nameKey` (`puck.blocks.names.<Key>`, present in all three
  locales). These keys come from the `ComponentConfigExtensions` augmentation
  in `block-library/block-meta.ts`; the wrappers spread the config and keep
  them. `block-library.catalog.ts` only holds the category order and which
  category has a group. Puck's `categories` are derived from the components;
  `block-meta.spec.ts` fails on missing metadata or a missing translation.
  The Puck component key never changes, saved documents store it.

### Puck record pickers

Every Puck field that points at records (article, page, event, member plan,
author, paywall) is the `record` field type (`recordField({model, multiple})`)
rendered by `RecordSelect` / `RecordMultiSelect` in
`libs/puck-content/editor/src/lib/record/` — never an id text input or a
bespoke dialog.

- **Single:** a search combobox; once chosen, the record is a row (thumbnail or
  model icon, title, status pill, subtitle) with Replace and Remove buttons.
- **Multiple:** the chosen records as an ordered list (drag handle, Move
  up/down, Remove) above an "Add …" combobox that stays open and toggles
  options with a checkmark. `max` disables the rest and shows `n / max`; `min`
  is helper text only.
- Search is debounced 300 ms, queries only while the list is open, and fetches
  the next cursor page (`skip: 1`) when the list is scrolled to its end.
- Data comes from one `RecordSource` per model in `record.sources.ts`
  (`useSearch`, `useRecords`). A new model is a `recordModels` entry plus a
  source; TypeScript then asks for its labels, icon and AI name. Specs swap
  sources through `RecordSourcesContext` instead of mocking Apollo.

## Translations

Editor copy lives in `apps/editor/src/app/locales/{en,de,fr}.json`; add every
key to all three. `locales.spec.ts` fails when a literal `t('…')` key is
missing or the three catalogs drift apart. It also checks `formErrorKeys` and,
in files importing `@wepublish/form/*` or `*.schema.ts` files importing
`zod/v4`, every `label|addLabel|description|helperText|placeholder|error` key,
the key passed to `setFieldError` and every `optionLabelPrefix` family, so
write those as string literals. A form component prop that takes text, like
`ArrayField`'s `addLabel`, accepts a key or a ReactNode the way `label` does;
a new one joins that list in `locales.spec.ts`. Inside `libs/form/*/src` every `'form.…'`
literal counts as a key. Classic-zod schemas of forms not yet migrated that
live at module level use `lazyMessage('key')` from
`apps/editor/src/app/utility.ts` instead of `t()`. Puck editor copy sits under `puck.*`. `libs/puck-content/editor` specs
load `en.json` through `vitest.setup-i18n.ts`; a spec that builds its own
i18next instance passes `i18next.getResourceBundle('en', 'translation')` as
its resources, or it renders keys.

Website copy lives in `libs/website/translations/src/lib/{de,fr}.json`, and
`catalogs.spec.ts` fails when the two drift apart. A tenant overrides single
keys in `libs/tenants/<tenant>/src/locales/*.json` through its config's
`translations.overrides`; the app passes them to `initWePublishTranslator`, and
specs load them with `applyTenantTranslations(tenant)`. The one bilingual site,
wepublish-site, loads the overrides of each locale and switches the language
per page in `apps/wepublish-site/src/page-language.ts` (`initWePublishTranslator`
alone gives every locale the same overrides and stays German). Override a key there rather than editing the shared catalog for one
site.

- **German:** Swiss Standard German (no `ß`), lowercase `du`. `E-Mail`, never
  `Mail` — compounds too (`E-Mail-Vorlage`, `Test-E-Mail`, `E-Mail-Server`).
  Brand names (Mailchimp, Mailgun, Mailpit) stay as they are. Quote with
  guillemets `«…»` (no inner spaces), never `„…“` or `"…"`.
- **French:** `vous`. The typographic apostrophe `’`, never `'`. Quote with
  `« … »` (spaces inside), never `"…"`.

## Nest

### GraphQL Models

- Prefer model re-use via interfaces and extending models than writing from
  scratch

### Services & resolvers

- Keep resolvers thin: argument handling and delegation. Business logic goes in
  the service, which is where it gets unit-tested.
- Use dataloaders (`*-dataloader.service.ts`) for relations to avoid N+1 queries.
- Throw the standard Nest exceptions (`NotFoundException`,
  `BadRequestException`) rather than returning null-ish sentinels.
- Log with Pino; report to Sentry. Never log tokens, passwords, or payment
  payloads.
- **API errors say where they come from.** Every payment, mail, challenge and
  tracking-pixel provider the `ProviderRegistryService` builds is wrapped by
  `withProviderErrorContext`, so its errors read `Payment provider "<name>"
  (<class>, id <id>) failed in <method>: …`; the error keeps its class
  (`instanceof MailProviderRecipientError` still works). Turn unknown errors
  into text with `describeError` and prefix context with `addErrorContext`
  (`@wepublish/utils/api`), never `e instanceof Error ? e.message : String(e)`
  or `JSON.stringify(e)`: SDKs like `bexio` reject with plain objects, which
  print as `[object Object]` / `{}`. The periodic job adds the subscription or
  invoice it was working on; that text is what the editor job log and ONE
  (`mediumStats.operations.periodicJobError`) show.

See [graphql-prisma.md](graphql-prisma.md) for the full schema workflow.
