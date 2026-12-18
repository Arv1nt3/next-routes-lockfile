# Contributing

Thank you for helping. This page explains how to set up the project, what a change has to pass, and how the tests are organised.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

You need the Node.js version in [`.node-version`](.node-version) and the npm version in the `packageManager` field of `package.json`. Another npm version refuses to work on the project, in `npm run` and `npx` as well as in the install, so set it up first:

```sh
npm install --global npm@12.2.3
npm ci
npm run check
```

**Pull request title** runs automatically when you open, reopen, edit or push to a pull request. It reads the title from the event without checking out code or requesting token permissions. Editing the title or description reruns only the title check.

**CI** cancels superseded runs on each push. To avoid a separate approval for the owner's own work, CI starts automatically when `Arv1nt3` opens or pushes to their own pull request from a branch in this repository. The owner should review any existing commits before opening the pull request.

All other pull requests and updates wait for a maintainer to review the commit and workflow changes, then approve `pr-ci` in GitHub Actions. This includes forks, Dependabot, reopened pull requests and someone else's push to the owner's branch. GitHub may also require approval before CI runs on a fork contribution. CodeQL follows its own scanning policy.

The separate **Pull request labels** workflow adds `documentation`, `github_actions`, `tests`, `cli` and `adapter` as applicable when a pull request to `main` opens, reopens or receives a push. It reads the [rules](.github/labeler.yml) from `main` and the changed paths from GitHub without checking out the proposed code. Labels can overlap and stay until removed manually. They have no effect on approvals or test selection.

After authorization, CI compares the proposed merge with the target branch or a push to `main` with its previous commit. A shorter check covers additions and edits to `README.md`, `CODE_OF_CONDUCT.md`, `PRIVACY.md`, `SECURITY.md`, `SUPPORT.md` and Markdown or GIF files directly under `docs/`. It checks formatting, suppressions, README headings linked by the CLI, version references and the README animation. Any other change, deletion or uncertain comparison runs full CI. The same **Required checks** job enforces both paths.

Full CI runs the commands from `npm run check` across several jobs with the Node.js version in `.node-version`. It also runs unit and integration tests on Windows and macOS. The Linux jobs request the newest patches of Node.js 24 and 22 and log the resolved versions. The oldest runtime job builds with the pinned tools, then checks the exact Node.js 22.12.0 runtime before running integration tests.

Full CI on pull requests and pushes to `main` tests the oldest supported Next.js release, the newest patch of each supported minor and the canary. A scheduled run checks the tip of the default branch at run time. It can miss intermediate commits. Scheduled, manual and release runs always use full CI with all supported stable versions and the canary. A canary failure blocks only the scheduled run. See [Tests](#tests) for the standalone build exception.

Run the offline workflow tests with `bash --noprofile --norc -eo pipefail .github/tests/workflows.sh` on Linux after `npm ci`. They run the workflow scripts with local registry and GitHub responses. The pinned Linux job requires these tests and the source, unit, package and integration checks.

Six Linux jobs run mutation testing in parallel. Each mutates a different set of source files. Stryker selects related tests for that set. The pinned Linux job runs the complete unit suite separately. The jobs use the same Stryker rules and 100% threshold as the local run. The offline checks compare all six sets with the source tree and require each file exactly once. Each job also checks how many files Stryker instrumented. A failed shard blocks CI.

Each shard reports Stryker totals once in the job summary. Individual Vitest failures are expected when a test detects a mutation. If a shard fails, check its step log for the cause.

Locally, `npm run check` still runs mutation testing in one pass. To run the mutation command from a single job on Linux, run these commands from the repository root after `npm ci`. Replace `1` with the shard number in the job name.

```bash
files="$(SHARD=1 TOTAL=6 bash .github/tests/mutation-files.sh)" &&
  npm run test:mutation -- --mutate "$files"
```

The Action job installs the packed command and checks matching routes, drift and setup failures. The release separately tests the archive it will publish.

## The gate

Every step blocks. None of them only reports.

| Step                       | What it checks                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run audit`            | No known vulnerability in the dependencies.                                                                                                       |
| `npm run format:check`     | Formatting, with Prettier.                                                                                                                        |
| `npm run typecheck`        | Types, with every strictness option of TypeScript switched on.                                                                                    |
| `npm run lint`             | oxlint with every category as an error, including the rules that need types.                                                                      |
| `npm run knip`             | No unused file, export or dependency.                                                                                                             |
| `npm run suppressions`     | No comment that switches a check off, and no skipped, focused or unfinished test.                                                                 |
| `npm run test:unit`        | Unit tests, with 100 % of statements, branches, functions and lines covered. A test that is skipped, is retried or asserts nothing fails the run. |
| `npm run test:mutation`    | Mutation tests of the modules in the folders of `src`, at 100 %.                                                                                  |
| `npm run build`            | The package builds with `tsc`.                                                                                                                    |
| `npm run package:check`    | The built package is what its `package.json` says, checked with publint and attw.                                                                 |
| `npm run test:integration` | Run real Next.js fixture builds and verify their lockfiles or expected diagnostics.                                                               |

### No way around a check

When a check complains, change the code. These are not accepted:

- comments that switch off a lint rule, a type error, formatting, coverage or a mutant
- skipped, focused or unfinished tests
- `any`
- files left out of coverage or out of knip

A rule can be switched off only in the configuration, with a comment that gives the reason, and only when two rules contradict each other, a rule contradicts Prettier, or a rule cannot apply to this project. Open an issue first if you think you found such a case.

## Tests

- **Unit tests** live next to the code, as `*.test.ts`. They test behaviour: what a function returns or prints for an input. Shared test data lives in `*.fixtures.ts`.
- To run some of the unit tests, name their file: `npx vitest run src/core/lockfile.test.ts`. A filter by the name of a test (`-t`) leaves the other tests of the file skipped, and a run with a skipped test fails.
- **Integration tests** in `integration` run the built CLI against real Next.js apps, including builds with Turbopack and selected webpack builds. They also cover updates, drift reports, adapters, a monorepo, build failures and loading the package.

On Next.js 16.3.0 through 16.3.4, the standalone monorepo fixture exercises a known adapter build failure. Success for this case means that the test observed the expected failure and diagnostic. It establishes no lockfile comparison for that combination.

`fixtures/static-export` has pages but produces no routes for a lockfile. Its test checks that diagnostic. `fixtures/typescript` type-checks a config and an adapter against the installed Next.js types.

The Action and release jobs also install the same archive offline in a separate consumer without Next.js. The pinned compiler checks every shipped declaration, public imports and config types with both NodeNext and bundler resolution. To repeat that check after `npm ci`, set `TARBALL` to the absolute archive path and `RUNNER_TEMP` to a temporary directory outside the checkout. Export both variables, then run `bash --noprofile --norc -eo pipefail fixtures/typescript/consumer/check.sh` from the repository root.

`integration/links.test.ts` reads and writes lockfiles through real symbolic links on Linux and macOS. File links on Windows require administrator rights or Developer Mode, so the Windows job omits that file.

To add a case, add a route to a fixture or add a new fixture, then write its lockfile and read it before you commit it:

```sh
npm run build
node dist/bin.js update --dir fixtures/app-router
```

Read the updated lockfile and independently verify each mode, time and row count against the build. For an existing app, update its count in `MATCHING` in `integration/lockfiles.test.ts` when needed. Check exact output and route assertions in `integration/update.test.ts`, `integration/webpack.test.ts`, `integration/adapters.test.ts` and `integration/monorepo.test.ts` before changing expectations.

For a new app, commit its reviewed lockfile and add a `MATCHING` entry with its route count. Fixture discovery also checks for apps without a lockfile and lockfiles without an entry. Run `npm run check` after either change.

The lockfile of `fixtures/drift` is out of date on purpose. Do not update it.

To test against another version of Next.js:

```sh
npm install --no-save next@canary
npm run build
npm run test:integration
npm ci
```

A route that Next.js renders the same way must get the same line on every supported version. If a fixture gives a different lockfile on a supported version, compare what the build reports before you look for a bug in the classification: the route table rounds revalidation times and leaves some routes out, so compare the times in `prerender-manifest.json`, which function or prerender each route belongs to, and the size of its prerendered shell. A difference that none of them explains is a bug.

## Code

- Source files are in `src`, with `.js` in import paths. Each folder holds one part of the tool, and a test sits next to the module it tests:

  | Folder    | What it holds                                                                     |
  | --------- | --------------------------------------------------------------------------------- |
  | `core`    | The lockfile format, the comparison of two builds, the classification             |
  | `adapter` | The Next.js adapter that records the routes during `next build`                   |
  | `build`   | Starting the build of an app and collecting what the adapter wrote                |
  | `report`  | What a run prints: text, JSON, and the annotations, summary and comment in GitHub |
  | `cli`     | The command: its arguments, `check` and `update`                                  |
  | `shared`  | Small helpers that several folders use                                            |

- The entry points, `src/bin.ts`, `src/adapter.ts` and `src/index.ts`, only start things. Logic lives in modules that tests can call.
- The package has no runtime dependencies. Please keep it that way.
- Every development dependency is pinned to an exact version. The peer dependency `next` is optional and stays `*`, so that npm installs the package beside any Next.js, a canary included; the command checks the version of Next.js when it runs.
- Before a push, check the exact development pins, lockfile changes, action SHAs, Node.js and npm against their release dates and security advisories. Use the latest compatible versions at least seven days old. Apply security fixes immediately and record the advisory for each exception. Check the transitive versions in the lockfile too.
- Dependabot checks daily and groups routine updates into one open pull request per ecosystem. Security updates are separate and have no cooldown. Maintainers update `.node-version` and npm manually. The npm version is written in `packageManager` and `devEngines` of `package.json`, as `NPM_VERSION` in `ci.yml`, `full.yml`, `action.yml`, `pack.yml`, `release.yml` and `verify.yml` under `.github/workflows` and under [Setup](#setup), and a test fails while they differ.
- `overrides` in `package.json` pins the `minimatch` that Stryker uses, because the version Stryker asks for has a known vulnerability that fails `npm run audit`. A maintainer keeps that pin current, and removes it once Stryker depends on a fixed version itself.
- Comments explain why, not what.
- Every message that a user sees says what happened, why it matters and what to do next.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/): `fix: count paths of a catch-all route`. The type is one of `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert` and `test`, and a scope, if any, is written in lower-case letters, digits and hyphens.
- Keep a commit small, and make sure `npm run check` passes on it.
- Give the pull request a title in the same form, written for someone who uses the tool. The check **Pull request title** fails while it is not, and runs again when you edit the title. Use a visible subject. Spaces or invisible formatting characters alone fail. A squash merge takes the title into the release notes. The check also accepts GitHub’s `Revert "…"` title with a visible subject.

## Releases

GitHub [releases](https://github.com/Arv1nt3/next-routes-lockfile/releases) are the changelog. GitHub generates notes from merged pull requests. Only the repository owner, `Arv1nt3`, may initiate, approve or retry a release. The workflow checks both the original actor and the user who requested each attempt. A writer may still be able to request a run on GitHub. An unauthorized request must stop before any release write.

### Before dispatch

1. Prepare the stable version in a pull request. Run `npm version <version> --no-git-tag-version` and update `src/cli/version.ts`, `action.yml` and every versioned example in the README, including the installation commands and Action workflow. Check that the release package is public and the version is new.
2. After merge, check every [required setting](#settings-the-repository-relies-on). Review the exact release workflow and the local workflows it calls on `main`. Check out the full reviewed SHA on Linux using the pinned tools and a clean tree with the committed executable bits.
3. Run `npm ci` and `npm run check`. Run `npm pack --json --pack-destination "$destination"` using an empty folder outside the checkout. Verify the archive contents, package identity, version, runtime and type imports, installed CLI and local Action using that same archive. Record its `integrity` field. Independently compare the base64 digest from `openssl dgst -sha512 -binary "$archive" | base64 --wrap=0` with the text after `sha512-`.
4. Check for drafts as described below. Save the reviewed SHA, archive, integrity, approval and checks outside the job logs. Request **Release** from the Actions tab on `main` with the full SHA as `commit` and the entire `sha512-…` value as `integrity`. Save the run ID. If the branch changed before dispatch, review the new commit separately.
5. Check for drafts again. Review the run and its initiator again before approving the `npm` deployment. The same run must pass CI and test a freshly packed archive with the approved digest. Stop if anything differs. Investigate file modes, checkout contents and tool versions before considering another build.

Run the following in Bash with GitHub CLI and jq. Use an account with push access for both draft checks. Inspect every page of the listing for the proposed tag. A published release lookup can return 404 even when a draft exists. The initial workflow check is read-only and cannot rule out a draft. Check the command’s exit status. Stop on any failure, an invalid or incomplete response, a draft for the proposed tag or an unexpected release. An empty array counts only after the entire command succeeds. The job that writes the tag checks the full list again before each write.

```bash
set -eo pipefail
gh api 'repos/Arv1nt3/next-routes-lockfile/releases?per_page=100' --paginate --slurp |
  jq -es '
    if length == 1 and (.[0] | type == "array" and length > 0 and
      all(.[]; type == "array" and all(.[];
        (.tag_name | type == "string" and length > 0) and
        (.draft | type == "boolean") and (.html_url | type == "string" and length > 0))))
    then [.[0][][] | {tag_name, draft, html_url}]
    else error("Invalid release listing")
    end'
```

The publishing job downloads by artifact ID and checks the package and bytes again. It has no checkout and uses short-lived OIDC credentials. A separate read-only job verifies the public version, latest version, downloaded bytes and signed provenance. It checks the package subject and digest against the signed statement. The signing certificate must confirm the GitHub issuer, workflow, owner and repository IDs, public repository, hosted runner, dispatch event, `npm` environment, reviewed commit and the same valid attempt of this run. Recheck the signer policy against authenticated npm attestations when updating npm. Only then can the job with repository write access create a tag and a public, stable, latest GitHub release.

### GitHub Marketplace

Listing the Action is optional. The release workflow publishes the versioned Action tag and GitHub release. Users can reference that tag immediately.

For a Marketplace listing, the owner reviews the [publishing requirements](https://docs.github.com/en/actions/how-tos/create-and-publish-actions/publish-in-github-marketplace), [developer agreement](https://docs.github.com/en/site-policy/github-terms/github-marketplace-developer-agreement), [license](LICENSE), [privacy notice](PRIVACY.md) and [support information](SUPPORT.md).

After the release succeeds, open the existing release for editing. If GitHub offers the Marketplace option, select it, review the categories and confirm the update. Verify the version on the listing. Keep the existing tag and assets intact. Do not dispatch another release or republish to npm for this step.

### If a run stops

Repeat the owner’s draft check. Check the public npm version, both latest values, the tag and the GitHub release independently. A failed lookup or incomplete response establishes no absence. Keep the original run ID and approval record.

- **npm accepted the upload or shows Validating.** A temporary 404 can occur while npm reviews the upload. Verification waits up to 24 times for 10 seconds across all registry reads if a resource returns 404 or `latest` still names an older stable version. If verification stops, wait for the version, `latest`, archive and provenance to become available. Use **Re-run failed jobs** on the original run. Do not start a new release or publish again.
- **No upload, no npm version, no tag and no release.** After correcting a transient failure, the owner can rerun the failed jobs. Review and approve any new request separately.
- **Tag or release without a published version.** Stop. Identify its creator and target. Do not construct a release for unpublished content or publish under a disputed tag. Select a fresh version in a pull request if ownership or identity remains uncertain.
- **A published version with incomplete GitHub state.** Rerun only the failed jobs of the original approved run. Check the original artifact is available when needed. A matching npm digest alone cannot identify its publisher. Wait for registry propagation if necessary, then retry verification. Never repeat a publication by hand.
- **Conflicting or missing evidence.** Stop on a different commit, run, archive, signature, tag target, or missing approval record. Investigate the discrepancy before preparing another version. Do not delete, move or force-push a release tag, or turn off protections for other releases.

GitHub limits reruns to 30 days and artifact retention may be shorter. If the original run cannot be retried, do not bypass verification with a tag or release command. Escalate to the owner for a separately reviewed recovery with the original approval record. Require the same signed publication checks as the workflow against the original run and digest. Decoding the attestation on its own cannot authenticate it.

A recovery must repeat the owner’s draft check before each write. It must create a missing ref with a create-only operation. Whether creation succeeds or reports a conflict, read the remote ref again and peel all annotated tags to the approved commit. Stop on any lookup failure, non-commit or mismatch. Check it again immediately before creating a release with `--verify-tag` and after creation. Confirm GitHub reports that tag as public, stable and latest, and that npm’s `latest` still resolves to the verified archive. If verification or a safe recovery is unavailable, leave the disputed version alone and prepare a new one.

### Settings the repository relies on

The owner checks these on the host before each release. Local checks cannot establish the host’s permissions.

- On `main` require **Required checks** and **Pull request title**, protect workflow changes and confirm the registered workflows match the reviewed files. Limit write and administration access, check ruleset bypasses, and require full commit SHAs for external actions. Use GitHub-hosted runners for untrusted jobs. Review the `RUNS_ON` variable and any accessible runner groups.
- Reserve write access for trusted maintainers who can approve `pr-ci`. Other contributors should use forks. Require GitHub approval for all outside contributors and inspect workflow changes before approving a run. [GitHub loads the workflow from the PR merge commit](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target), so a change can remove the environment check before branch protection applies.
- Keep `pr-ci` secretless with only maintainers as required reviewers and administrator bypass disabled. Set `PR_CI_REVIEW=required` only in that environment. Check the reviewers separately, since this variable detects a missing environment but cannot prove who can approve. Keep `ci-automatic` free of secrets and approval rules for the owner's eligible pull requests, pushes to `main`, nightly checks, manual runs and release CI.
- Restrict the `npm` environment to `main` and its sole reviewer to the owner. Allow owner self-review for a solo release. Disable administrator bypass and verify that the publish job waits for approval.
- Block updates and deletion of `v*` tags without exceptions. While the owner is the only maintainer with write access, GitHub still permits manual tag creation. Leave creation to the Release workflow after it verifies the npm publication. Check write access for collaborators, apps, deploy keys and workflow tokens before publishing. Only the owner may administer releases.
- Before granting another maintainer write access, restrict `v*` creation to a dedicated release identity and verify that the Release workflow can use it. Keep the rules against updates and deletion separate so the release identity cannot bypass them.
- Confirm private vulnerability reporting is enabled and the form in [SECURITY.md](SECURITY.md) works.
- On npm, confirm ownership of `next-routes-lockfile` and check that `latest` matches the last stable release. Confirm a trusted publisher for `Arv1nt3/next-routes-lockfile`, `release.yml` and environment `npm`. Allow direct `npm publish` because staged publishing alone cannot complete this workflow. Set up a new publisher within two days of first use so it has not expired. Keep long-lived publishing tokens out of the repository.

## Reporting a bug

Include the failing command’s exact version, the Next.js version, the route, its `next build` line and the corresponding lockfile line. For the Action include its ref and the package version printed during installation. Say whether you used the default package, an exact version override or a local archive. Give the override version or the archive’s SHA-512 digest when applicable. Omit the archive path.

Issues are public. Remove secrets, private paths and settings. Reproduce ordinary bugs with anonymized examples and report vulnerabilities through [SECURITY.md](SECURITY.md).
