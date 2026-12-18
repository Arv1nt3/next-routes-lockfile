# next-routes-lockfile

This CLI compares how Next.js routes render with the rows in `next-routes.lock`. Read [README.md](README.md) for the public contract and [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and pull requests.

## Working on a change

- Use the Node.js version in `.node-version` and the npm version in `package.json` (`packageManager`). Run `npm ci` from the repository root.
- Reproduce a bug before fixing it. Add a regression test that fails for the original reason, then check the fix and the inverse case.
- Run a whole test file with `npx vitest run src/core/lockfile.test.ts`. Name filters (`-t`) leave skipped tests. Each test must assert something and pass without retries.
- Use `npm run test:unit` for coverage, `npm run test:mutation` for mutations and `npm run build && npm run test:integration` for real Next.js builds. Format with `npm run format`.
- Run the full local gate, `npm run check`, before each commit. Require exit 0 from audit, formatting, types, lint, knip, suppressions, unit tests, mutations, build, publint, attw and integration.
- For workflow changes, also run `bash --noprofile --norc -eo pipefail .github/tests/workflows.sh` on Linux with jq. Keep PR jobs on hosted runners. Run full CI automatically only when the owner opens or pushes to their own PR from this repository. Require fresh `pr-ci` approval otherwise, including for Dependabot and reopened PRs. Keep the title check automatic, with no checkout or token permissions.
- Fix failing code or tests. Preserve 100% coverage and mutation score, test selection and timeouts. Never add suppressions, `any`, exclusions or skipped, focused or unfinished tests.
- If a rule conflicts with another rule or Prettier, or cannot apply to the project, open an issue first. Only a maintainer-approved configuration change with a documented reason can grant an exception.

## Code and tests

- Keep `src/bin.ts`, `src/adapter.ts` and `src/index.ts` thin. Put logic under `src` in `core` (routes), `adapter` (inside Next.js), `build` (launch), `report` (output), `cli` or `shared`. Keep `*.test.ts` and `*.fixtures.ts` beside it.
- Use ESM with `.js` import paths in `src` and `.ts` in `scripts` and `integration`. Use async APIs and `node:fs/promises` throughout. Do not use `*Sync` calls.
- Keep runtime dependencies empty. Pin dev dependencies exactly and keep the optional `next` peer at `*` for canaries. Before pushing, check dependency pins, lockfile changes, tools and action SHAs against the latest compatible versions at least seven days old. Apply security fixes immediately and cite the advisory.
- Limit files to 300 lines and 10 imported modules including types. Limit functions to 50 code lines, including `describe` callbacks.
- Sort multi-name imports before single-name imports, then by first name, capitals first. `npx oxlint --fix` sorts object keys.
- Give every nonzero number a named constant, including in tests. Use named fields in fixture tables. `vitest/require-test-timeout` requires a literal for `testTimeout`.
- Use names of at least two characters, module-level helpers, `for` loops instead of `reduce` and `undefined` instead of `null`. Pass a lookup function instead of a `ReadonlyMap` parameter.
- Comments explain why. Remove dead code and placeholder text. User messages explain what happened, the impact and the exact recovery command.

## Route evidence and fixtures

- For [builds](docs/builds.md) and [lockfiles](docs/lockfile.md), use evidence available since Next.js 16.2.0. Identical route evidence must give identical rows across versions and bundlers.
- Compare native and recorded builds using adapter outputs, manifests and shell sizes. The printed table rounds times and omits routes. If the evidence is insufficient, report an error.
- Edit private fixture copies in tests. Read every generated lockfile and verify modes, intervals and path counts independently before committing.
- Register apps in `integration/lockfiles.test.ts`. Check route counts and exact output in all affected tests, including standalone builds. See [fixture exceptions](CONTRIBUTING.md#tests).
- Keep `fixtures/drift` stale. `fixtures/static-export` has no lockfile. `fixtures/typescript` checks types. A known upstream failure requires its specific diagnostic.

## Review and release

- Keep [reports](docs/reports.md) free of secrets. Follow [SECURITY.md](SECURITY.md) for private vulnerability reports. Keep plans, notes and logs outside the repository.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md). Use small Conventional Commits and a user-facing PR title in the same form. GitHub generates release notes from merged PRs. There is no changelog file.
- Follow the [release checklist](CONTRIBUTING.md#releases) for package or release changes. Only the owner may initiate, approve or retry publication.
