# next-routes-lockfile

A lockfile-style CI check for how Next.js routes render. Read README.md for the product and CONTRIBUTING.md for the full rules.

## Commands

- `npm ci` installs. Node.js and npm versions are pinned in `.node-version` and `package.json`.
- `npm run check` runs every gate. A change is done when it passes.
- `npm run test:unit` runs the unit tests with coverage. `npx vitest run src/<folder>/<file>.test.ts` runs one file.
- `npm run build && npm run test:integration` builds the apps in `fixtures` with Next.js. The standalone tests require the specific upstream error on affected releases.
- `npm run format` formats.

## Gates

All block: npm audit, Prettier, `tsc` with every strictness option, oxlint with every category as an error, knip, the suppression check, unit tests at 100 % coverage, mutation tests at 100 % for the modules in the folders of `src`, the build, publint, attw, and the integration tests.

When a gate complains, change the code. Never add a comment that switches a check off, a skipped or focused test, `any`, or an exclusion. An exception goes in the configuration with a reason, and only after a maintainer agrees.

`npx oxlint --fix` sorts object keys by itself. Imports are sorted by hand: one of several names before one of a single name, then by the first name, capitals first. A file holds at most 300 lines and imports from at most 10 modules, a module imported only for types included, and a function at most 50 lines of code, a `describe` callback included, so split a module or a test file before it grows past them. Give each nonzero number a named constant, including in tests. Keep timeouts, thresholds and expected counts exactly as specified. The `vitest/require-test-timeout` rule requires the value of the named `testTimeout` setting to be a numeric literal. Fixture tables also use named data fields such as `routes`.

Write a `for` loop instead of `reduce`, `undefined` instead of `null`, names of at least two characters, and helpers at module scope rather than inside another function. A parameter cannot be a `ReadonlyMap`: pass a lookup function instead.

## Conventions

- Source is in `src`, ESM, with `.js` in import paths. `scripts` and `integration` use `.ts` in import paths.
- Folders of `src`: `core` (lockfile, comparison, classification), `adapter` (runs inside `next build`), `build` (starts the build), `report` (output), `cli` (the command), `shared`.
- `src/bin.ts`, `src/adapter.ts` and `src/index.ts` are thin entry points. Logic goes in modules with unit tests next to them (`*.test.ts`, helpers in `*.fixtures.ts`).
- No runtime dependencies. Pin every development dependency to an exact version. The optional peer `next` stays `*`, so the package installs beside a canary.
- Code in `src`, `scripts` and `integration` is async: `node:fs/promises`, no `*Sync` calls.
- Use the adapter outputs and build manifests available since Next.js 16.2.0. Compare identical route evidence consistently. Check changes across versions and bundlers against native builds and flag a result you cannot establish safely.
- A user-facing message says what happened, why it matters and the exact command to run next.
- Each fixture app has a committed `next-routes.lock`, except `fixtures/static-export`: a static export reports no routes that a lockfile can hold. `fixtures/typescript` is no app: it type-checks the package against the types of Next.js. Read a lockfile before committing it. `fixtures/drift` is out of date on purpose. Register every new app in `integration/lockfiles.test.ts` and check the counts and output in every test that builds it. Use private copies when changing fixture inputs.
- Comments explain why. No commented-out code and no placeholder text.
- Conventional Commits, small commits, each passing `npm run check`. A pull request title has the same form: it becomes a line in the release notes, and there is no changelog file.
- Keep notes, plans and logs out of the repository.
