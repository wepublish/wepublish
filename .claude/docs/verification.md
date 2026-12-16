# Verification

**Evidence before assertions.** Never say "done", "fixed", "working", or "tests
pass" without having run the command and read its output in this session. If you
did not run it, say so: "I have not run the test suite."

Never report success based on "the change looks right". Never claim a test passes
because you wrote it.

## The gate

Before claiming any code change is complete, run **lint + test for the affected
projects**, then **typecheck what you touched**.

```bash
# 1. Lint + test everything your change touches (fast — Nx caches)
pnpm nx affected -t lint test --uncommitted

# On a feature branch, compare against the base branch instead:
pnpm nx affected -t lint test --base=origin/master
```

```bash
# 2a. Libs — typecheck through the build target
pnpm nx build <project>                    # e.g. membership-api

# 2b. Apps — not covered by lint, test, or any build target
pnpm tsc -p ./apps/<app> --noEmit          # single tenant app
pnpm nx run editor:typecheck               # editor-app:typecheck first, then the shell + every libs/*/editor it imports
pnpm nx affected -t typecheck --exclude=editor,editor-app   # apps, as CI runs it (cached)
```

For `editor`, `media` and `api-example`, `tsc -p ./apps/<app>` checks nothing
(solution-style `tsconfig.json`: `"files": []`, only `references`): use their `typecheck`/`build` target or `-p apps/<app>/tsconfig.app.json`.
An editor lib's types are only checked there — its Vitest run strips them.
`libs/editor/app/src/routes/**` is the exception: `editor-app:typecheck` excludes
it, because `createFileRoute('/editor')` only type-checks against an app's
`routeTree.gen.ts`. Check those files with a tenant's typecheck
(`pnpm nx run website-example:typecheck`).

`nx build <project>` runs `tsc` across the whole library rather than only the
files a spec happens to import, so it is what catches a type error in a file no
test reaches — including a **stale generated client**. If `@prisma/client` is
missing fields you just added to `schema.prisma`, run `pnpm prisma generate`.
When a lib has no `build` target, add one where it makes sense.

If `--uncommitted` returns nothing but you know you changed files, you have
probably already staged or committed them — use `--base=origin/master`.

### Single project (while iterating)

```bash
pnpm nx test <project>            # e.g. article-api, article-website
pnpm nx lint <project>
pnpm nx test <project> --watch    # Vitest projects only
```

Nx project names are `<domain>-<layer>`. List them with `pnpm nx show projects`.

### Whole workspace (rarely needed)

```bash
pnpm run lint            # all projects
pnpm run test            # all projects, serial — many minutes
pnpm run test-backend    # NestJS/backend projects
pnpm run test-website    # *website* projects
```

Prefer `nx affected`. The full run is what CI is for; running it locally on every
change wastes minutes and tempts you into skipping verification entirely.

## What CI enforces

Your local gate mirrors these. A change that passes locally but fails here is
still a broken change.

| Workflow | Command | Covers |
| --- | --- | --- |
| `lint.yml` | `nx-scoped.sh -t lint` | ESLint |
| `test.yml` | `nx-scoped.sh -t test` | All Vitest projects (backend and website) + coverage, with Postgres 18. Split over 4 shard jobs, with Nx projects balanced by spec-file count, at `--parallel=6`. The `Test` job only reports whether all shards passed |
| `website-typecheck.yml` | `nx-scoped.sh -t typecheck --exclude=editor,editor-app`, plus `nx run api-example:build --skip-nx-cache` | Each website app's `typecheck` target (`tsc --noEmit`), cached by Nx, `--parallel=3`. The `Build apps` job compiles the whole API (`api-example`) on every code change, including `master`, and builds `editor` (whose typecheck runs `editor-app:typecheck`, kept out of the parallel job for memory) and `media` through `nx-scoped.sh` (only when affected on PRs, always on `master`) |

All three go through [tools/ci/nx-scoped.sh](../../tools/ci/nx-scoped.sh).
Pushes to `master` always run the full set. On PRs the
`NX_AFFECTED_SCOPE` repository variable picks the mode. It is set to `affected`,
which runs only what `nx affected` picks against the merge base from
`nrwl/nx-set-shas`. `shadow` (also the default when unset) still runs
everything, logs what `nx affected` would have picked, and warns if a failing
project was outside that set. `.nxignore` hides `image/api`,
`block-content/api`, `testing` and `mocks/website` from Nx, so `nx affected` never
selects their dependents; the always-on `api-example` build is what catches
breakage in the API ones. Their own tests run outside Nx: shard 1 of
`test.yml` calls Vitest on `libs/image/api`, `libs/block-content/api`
and `libs/mocks/website` on every PR and every `master` push, and
`codecov-upload.sh` falls back to the
`name` in `project.json` for their Codecov flags. Even in
`affected` mode the script runs the full set when the base doesn't resolve, or
when the diff touches non-Markdown files but affects no project besides the
root `wepublish` project. The three workflow files are `sharedGlobals` in
`nx.json`, so editing one marks every project affected.

A PR that only touches docs and AI tooling (`docs/`, `agent/`, `.agents/`,
`.ai/`, `.claude/`, any `*.md`, the editor rule files) skips lint, tests,
typecheck, the `api-example` build and CodeQL. The reusable
[changes.yml](../../.github/workflows/changes.yml) workflow runs
[tools/ci/changes.sh](../../tools/ci/changes.sh) to decide. The gate is a
job-level `if:`, never an `on: paths` filter: a workflow skipped by a path
filter leaves its required checks Pending forever, while a job skipped by `if:`
reports Success. Both secret scans always run. If the file list can't be read,
everything runs.

Docker images are only built when something deploys them: on `master`
(`on-master-publish-master-artifacts.yml`), for a `review_<nn>_<project>`
label (`on-pr-label-deploy-review.yml`), and for `deploy_*` tags. Unlabelled
PRs build no images. `on-pr-review.yml` still calls the backend image workflow,
but with no tags, so every build job is skipped. Branch protection on `master`
requires the five `Docker backend images / Build and push …` checks, and a
skipped job reports Success. A Docker-only break therefore shows up on the
`master` build.

`website-typecheck.yml` **skips** `api-example`, `editor`, `bka`, and `media`;
see [gotchas.md](gotchas.md#️-four-apps-are-excluded-from-the-typecheck-ci-job).

Coverage is uploaded by [tools/ci/codecov-upload.sh](../../tools/ci/codecov-upload.sh):
one upload per Nx project, flagged with the project name, and a failed upload
fails the job. `.codecov.yml` turns on carryforward for every flag, so a project
that a run skipped keeps its last coverage instead of dropping to 0%. lcov paths
are repo-relative (`projectRoot: workspaceRoot` in `vitest.shared.ts`); without
that, every project's `src/index.ts` collides at Codecov. The script skips
reports with no lines outside the `.codecov.yml` `ignore` list (every `apps/*`
project, libs without real tests): Codecov rejects those as `REPORT_EMPTY`, and
one errored upload hides the whole commit's coverage ("incomplete uploads").

## Reporting results

State the actual outcome:

- ✅ `pnpm nx affected -t lint test --uncommitted` — 4 projects, all passed
- ❌ 2 tests fail in `article-api` — paste the failing assertion
- ⚠️ Did not typecheck; change was library-only

If tests fail, **say so and show the output.** Do not fix a failing test by
loosening the assertion or deleting the case. Diagnose the cause before you
patch: a test you weakened to make it green is a regression you shipped.

## Formatting

Do **not** run Prettier manually. A Husky `pre-commit` hook runs
`pretty-quick --staged` over `{apps,libs}/**/*.{js,ts,tsx,json}`. Formatting-only
diffs from a manual run create noise in the review. It skips what
`.prettierignore` lists, which must include all generated code (see
[graphql-prisma.md](graphql-prisma.md)).
