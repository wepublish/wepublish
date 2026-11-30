# We.Publish Coding Conventions

Repo-specific Nest and React patterns. Formatting, Emotion, lint-enforced rules
and the React/Nest style rules live in
[code-style.md](../.claude/docs/code-style.md); the schema → codegen flow is in
[graphql-prisma.md](../.claude/docs/graphql-prisma.md).

## NestJS

### Module shape

```typescript
@Module({
  imports: [PrismaModule, /* other domain modules */],
  providers: [MyService, MyResolver, MyDataloaderService],
  exports: [MyService, MyDataloaderService],
})
export class MyModule {}
```

### `@PrimeDataLoader`

Services inject `PrismaClient` directly. Decorating a service method with
`@PrimeDataLoader(<Dataloader>)` populates the dataloader cache from that
method's result, so resolving that entity as a field later does not re-query:

```typescript
@Injectable()
export class ArticleService {
  constructor(
    private prisma: PrismaClient,
    private trackingPixelService: TrackingPixelService
  ) {}

  @PrimeDataLoader(ArticleDataloaderService)
  async getArticleBySlug(slug: string) {
    return this.prisma.article.findFirst({ where: { slug } });
  }
}
```

Every entity resolved as a field needs a `*-dataloader.service.ts`. Resolving a
relation with a direct Prisma call inside a list query is an N+1.

### Resolver shape

```typescript
@Resolver(() => Article)
export class ArticleResolver {
  constructor(
    private articleDataloader: ArticleDataloaderService,
    private articleService: ArticleService
  ) {}

  @Public()
  @Query(() => Article)
  async article(@Args('id', { nullable: true }) id?: string) { ... }

  @Permissions(CanCreateArticle)
  @Mutation(() => Article)
  async createArticle(
    @Args() input: CreateArticleInput,
    @CurrentUser() user: UserSession | undefined
  ) { ... }

  @ResolveField(() => [Tag])
  async tags(@Parent() parent: PArticle) { ... }
}
```

### Auth decorators

| Decorator | Effect |
| --- | --- |
| `@Public()` | Endpoint requires no authentication |
| `@CurrentUser()` | Injects the current `UserSession`, or `undefined` |
| `@Permissions(CanCreateArticle)` | Requires that specific permission |
| `@PreviewMode()` | Checks whether the user has preview access |
| `@Feature('key')` | Requires the feature to be switched on for this medium, **in addition** to the above |

Guard every field that exposes user or payment data, and **test the deny
path** — note the caveat about unguarded resolver specs in
[testing.md](../.claude/docs/testing.md).

### Feature toggles (per medium)

Ship unfinished work on master behind a flag instead of on a deploy branch:

1. Add `{key, description, stage}` to `FEATURES` in
   `libs/features/src/lib/features.ts`.
2. Gate the API with `@Feature('key')` (`@wepublish/features/api`).
3. Gate the editor with `<FeatureControl feature="key">` around nav items and
   `createCheckedFeatureComponent('key')` around routes (`@wepublish/ui/editor`).
   Gate a website page with `useWebsiteFeature('key')` (`@wepublish/utils/website`).
   The `features` query needs a session, so only use it on pages behind the auth
   guard, and prefetch `FeaturesDocument` in their `getInitialProps`.
4. Once the CMS reports the key, staff switch it on per medium in One
   (Clients → features); see [external-services.md](../.claude/docs/external-services.md).

The schema and the migrations stay the same for every medium; only access is
gated. When the feature is ready for every medium, delete the entry and its
`@Feature` / `FeatureControl` / `useWebsiteFeature` checks in the same change. `FeatureKey` is typed
from the registry, so a forgotten check fails to compile.

### Settings (per instance, edited in the editor)

An option the medium changes itself lives in the `settings` table, not in env.
Reference: `SUBSCRIPTION_EXTEND_WINDOW_DAYS`. Adding one touches four places:

1. `SettingName` in `libs/settings/api/src/lib/setting.ts` (key = GraphQL enum
   value, string = row name); read it via `SettingDataloaderService` or
   `SettingsService.settingByName` with a code default for a missing row.
2. A migration that inserts the default with `ON CONFLICT ("name") DO NOTHING`,
   plus the same upsert in `libs/api/prisma/seed.ts`.
3. Editor: the key with its bounds, `label` and `description` in
   `libs/settings/editor/src/lib/settings.schema.ts`, placed in a section of
   `settings.view.ts` (numbers get a `form.units.*` `unit` there); labels in
   all three `apps/editor/src/app/locales/*.json`; the `storedSettings`
   fixture in `settings-page.spec.tsx` (typecheck asks for it).
4. A changelog entry (`libs/api/changelogs/README.md`).

### Models

`@ObjectType()` / `@Field()` for output, `@InputType()` for input, `@ArgsType()`
for query arguments; validation via class-validator or Zod. List args are
cursor-based:

```typescript
@ArgsType()
export class ArticleListArgs {
  @Field(() => Int, { nullable: true }) take?: number;
  @Field({ nullable: true }) cursorId?: string;
}
```

## React

Styling, forms, i18n and Website Builder rules are in
[code-style.md](../.claude/docs/code-style.md). Operations are generated as
`XDocument`s — import them from `@wepublish/editor/api` or
`@wepublish/website/api` and pass them to Apollo's `useQuery` / `useMutation`,
never hand-write a query; see
[graphql-prisma.md](../.claude/docs/graphql-prisma.md).

Frontend errors surface through the Apollo `onError` link plus per-query error
state, and report to Sentry alongside the backend.

### Editor command palette

`Mod+K` (Cmd on a Mac, Ctrl elsewhere) opens a command palette over the whole
editor, unless a focused widget already handled the keystroke
(`event.defaultPrevented`) — the richtext editor claims it for its link menu.
The binding is a `useHotkey` from `@tanstack/react-hotkeys` registered with
`preventDefault: false`: the library prevents the default *before* the
callback runs, so leaving it on would make every press look already handled.
The trigger's shortcut label comes from `formatForDisplay` on the same
`COMMAND_PALETTE_HOTKEY`, and specs that pin a platform must call
`HotkeyManager.resetInstance()`, because the manager reads the platform once.
Its commands are
plain data, split across `navigationCommands.tsx`, `createCommands.tsx` and
`accountCommands.tsx`, and brought together by
[apps/editor/src/app/commandPalette/commands.tsx](../apps/editor/src/app/commandPalette/commands.tsx).
**Add a route to `app.tsx` and you add it here**, with the same
`qualifyingPermissions` the sidebar uses, and the same `feature` wherever the
sidebar wraps the entry in `FeatureControl`;
`commands.spec.ts` runs every command's `perform` against a fake `navigate`
and fails on any route the router serves that no command reaches (routes
needing an `:id` are excluded by name).

Every command carries its own `perform(context)`; navigation is just the
common case of one (`perform: ({navigate}) => navigate('/articles')`), not a
shape the registry privileges, so a command that opens a dialog or fires a
mutation fits without changing anything. `context` carries `navigate` and
`close`.

Groups (`favourite`, `navigate`, `create`, `account`) are the headings; add one
by extending `CommandGroup` and its `commandPalette.groups.*` translations.
`favourite` is not a list of its own — it is `favourite: true` on a command,
which promotes it out of whichever group it was declared in. It only forms a
block while the query is empty, and folds back into `navigate` as soon as the
reader types.

The palette itself is generic and lives in
[libs/ui/editor/src/lib/commandPalette](../libs/ui/editor/src/lib/commandPalette).

### Editor page titles

A new `app.tsx` route also needs an entry in
[pageTitles.ts](../apps/editor/src/app/pageTitle/pageTitles.ts) (path →
`pageTitles.*` key, translated in en/de/fr); `DocumentTitle` sets
`<page> · We.Publish` from it, and `pageTitles.spec.ts` fails on any route
without one, `:id` routes included. The editor's favicons
(`apps/editor/public/assets`, path `/assets/`) and wepublish-site's
(`apps/wepublish-site/public`, path `/`) come from RealFaviconGenerator
(`npx realfavicon generate`), fed the "we" path of `ui/logo.tsx` clipped to
the "w" (`<clipPath>` rect `x=-1 y=0 w=43 h=45`, viewBox `-5.25 -3.2 52 52`)
at `imageScale: 1`; the tab icon sits on a white tile with
`backgroundRadius: 0.4` so it reads on dark tabs. Crop with the viewBox alone
and RFG sizes the icon from the whole "we", leaving it off-centre.

### Website shell (header / footer per route)

Every tenant `_app.tsx` renders `NavBar` / `FooterContainer` only when
`useLiveWebsiteShell(pageProps)` says so. A route hides them by returning
`shell: {showNavigation?, showFooter?}` in its `getStaticProps` props, so
don't hide them with CSS. Page routes (`[slug].tsx`, `index.tsx`) build
`shell` from the page's `hideHeader` / `hideFooter` with `getPageShell`
([website-shell.ts](../libs/utils/website/src/lib/website-shell.ts)). A new
tenant has to do the same. On a route that returned a `shell`, the flags of
the page `PageContainer` loaded in the browser win (`usePageShell`): the
server query is anonymous, so an unpublished page is `null` there and the
editor preview would otherwise always show header and footer.

### Website dates

Dates show in the visitor's browser time zone. The server can't know it, so the
server render and the hydration pass use `SITE_TIME_ZONE` (Europe/Zurich) and
React re-renders in the browser's zone right after (`useTimeZone()` from
`@wepublish/website/builder`, a `useSyncExternalStore`). `date.format` from
`useWebsiteBuilder()` already gets that zone; tenant formatters take it as their
third argument. Anything else formats with Intl and `{timeZone: useTimeZone()}`
(`isSameDayInTimeZone` for same-day checks). Never format a date without a
zone during render (plain date-fns `format`, `toDateString`, zone-less
`toLocale*`): the server runs in UTC and `suppressHydrationWarning` keeps its
text, so visitors would see different days or times for the same date.

## File naming

- Nest: `<name>.module.ts`, `<name>.service.ts`, `<name>.resolver.ts`,
  `<name>.model.ts`, `<name>-dataloader.service.ts`
- Specs: `<name>.spec.ts`, co-located with the source — never `.test.ts`
- React components: PascalCase function, kebab-case file name
