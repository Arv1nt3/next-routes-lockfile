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

`npm run check` is the whole gate. CI runs this command on the Node.js of `.node-version`, runs the unit and integration tests on the newest releases of Node.js 24 and 22, and runs the integration tests on Node.js 22.12.0, the oldest release that `engines` in `package.json` allows. CI adds what one machine does not cover: the unit and integration tests on Windows and macOS, the integration tests with other versions of Next.js (on a pull request and on `main` the oldest supported one, the newest patch of every minor version since and the canary; every night and for a release every release since the oldest supported one, and the canary), and a run of the GitHub Action on the package as the commit builds it.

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
| `npm run test:integration` | Real `next build` runs of the apps in `fixtures`, compared with their lockfiles.                                                                  |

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
- **Integration tests** live in `integration`. They run the built command line against the apps in `fixtures` with a real `next build`. Each app but one has a committed `next-routes.lock`, and is checked against it, with Turbopack and some with webpack too. Other tests run `update`, a drift with its annotations, job summary and comment, adapters, a monorepo and builds that fail, and load the built package. `fixtures/static-export` has pages but no lockfile: its export reports no routes that a lockfile can hold, and its test is that the command says so. `fixtures/typescript` is not an app. It types a config and an adapter with the types of the installed Next.js, and the test is that TypeScript accepts them. `integration/links.test.ts` writes and reads the lockfile through real symbolic links. Windows lets only an administrator, or a machine in Developer Mode, make a link to a file, so `vitest.integration.config.ts` leaves that file out on Windows, and it runs on Linux and macOS.

To add a case, add a route to a fixture or add a new fixture, then write its lockfile and read it before you commit it:

```sh
npm run build
node dist/bin.js update --dir fixtures/app-router
```

A new fixture app needs a lockfile, and a line in `MATCHING` in `integration/lockfiles.test.ts` with its number of routes, so that `check` runs against its lockfile there. A test finds every app in `fixtures` by its `next.config` or its `app` or `pages` folder, and fails while an app has no lockfile or a lockfile has no line.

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
- Dependabot raises the dependencies and the actions, but not `.node-version` or the npm version. A maintainer raises those. The npm version is written in `packageManager` and `devEngines` of `package.json`, as `NPM_VERSION` in both workflows and under [Setup](#setup), and a test fails while they differ.
- `overrides` in `package.json` pins the `minimatch` that Stryker uses, because the version Stryker asks for has a known vulnerability that fails `npm run audit`. A maintainer keeps that pin current, and removes it once Stryker depends on a fixed version itself.
- Comments explain why, not what.
- Every message that a user sees says what happened, why it matters and what to do next.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/): `fix: count paths of a catch-all route`. The type is one of `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert` and `test`, and a scope, if any, is written in lower-case letters, digits and hyphens.
- Keep a commit small, and make sure `npm run check` passes on it.
- Give the pull request a title in the same form, written for someone who uses the tool. The check **Pull request title** fails while it is not, and runs again when you edit the title. A pull request is merged as one commit that takes its title, and that title becomes a line in the notes of the next release. The title that GitHub gives a pull request that reverts another one is accepted as it is.

## Releases

There is no changelog file. The [releases](https://github.com/Arv1nt3/next-routes-lockfile/releases) are the changelog, and GitHub writes their notes from the pull requests merged since the release before.

A maintainer makes a release in two steps:

1. A pull request raises the version: `npm version <new version> --no-git-tag-version`, then the same version in `src/cli/version.ts`, in `action.yml` and in every example of the README that names a version, both workflows included. A test fails while they differ.
2. After the merge, the maintainer starts the **Release** workflow on `main` from the Actions tab. It runs the jobs of CI on that commit and goes on once the required ones pass, builds the package once, publishes that file to npm, and creates the tag and the release. Before the publish the run waits until a maintainer approves the deployment to the `npm` environment.

A run that stops after the publish, before the tag or the release, is finished by running its failed jobs again; a new run of the workflow stops and says so, as it cannot tell which run that was, or whether a run of this workflow made the tag or published the version at all. GitHub lets a run start again for 30 days, and keeps the packed file as long. After that, or when the workflow says to, finish the release by hand:

1. Find the commit that npm has the version from. The page of the version on npmjs.com names it under Provenance, with the run that published it, and so does this command: `curl -s https://registry.npmjs.org/-/npm/v1/attestations/next-routes-lockfile@<version> | jq -r '.attestations[] | select(.predicateType == "https://slsa.dev/provenance/v1") | .bundle.dsseEnvelope.payload | @base64d | fromjson | .predicate | .buildDefinition.resolvedDependencies[0].digest.gitCommit, .runDetails.metadata.invocationId'`. Check that the run is one of the **Release** workflow of this repository. When its log still exists, its job **Build the package** printed the digest of the package, and `npm view next-routes-lockfile@<version> dist.integrity` has to print the same.
2. A version without provenance, from another repository or workflow, or with another digest, was not published by this workflow. Do not tag it. Ask the other maintainers who published it, and release the next version instead.
3. When there is no tag `v<version>`, which `git ls-remote --tags origin v<version>` then shows by printing nothing, create it at that commit together with the release: `gh release create v<version> --target <commit> --title v<version> --generate-notes`.
4. When the tag exists, `git fetch --force origin tag v<version>` and then `git rev-parse 'v<version>^{commit}'` print the commit it names, and fail when it names no commit. When that is the commit of step 1, create the release with `gh release create v<version> --verify-tag --title v<version> --generate-notes`. When it is not, the tag is wrong: ask whoever made it what it is for. When it is no release, a repository admin switches off the ruleset that protects release tags, moves the tag with `git push --force origin <commit>:refs/tags/v<version>`, and switches the ruleset on again. Then create the release as above.

The publish needs no npm token stored in the repository. The job gets a short-lived credential from GitHub (`id-token: write`), and npm accepts it through a trusted publisher in the settings of the package on npmjs.com, for this repository, the workflow `release.yml` and the environment `npm`, and that publisher must allow `npm publish`: one created after 3 September 2026 allows only staged publishing unless that option is ticked. Create the publisher at most 2 days before its first publish, because npm lets a new one expire when nothing has used it by then. npm shows those settings only for a package that exists, which is why the name was claimed with a placeholder version, `0.0.0`, published by hand.

### Settings the repository relies on

The workflows and documents of this repository count on these settings of the repository on GitHub. Nothing checks them, so a maintainer looks at them before a release:

- The environment `npm` has a maintainer as required reviewer and allows only `main`. Without that rule, a release does not wait for an approval before it publishes.
- The rules of `main` require the checks **Required checks** and **Pull request title**.
- A ruleset protects the tags `v*` from being moved or deleted. Without it, a tag could be moved after the release named it, to a commit that the package does not come from.
- Private vulnerability reporting is on. [SECURITY.md](SECURITY.md) sends reports there, and without it the form is missing.

## Reporting a bug

A bug report is most useful with the route, how Next.js says it renders (the line of the `next build` table), and what the lockfile says. The version of Next.js matters too. An issue is public: take secrets, private paths and settings out of what you paste, and report what you cannot share there as described in [SECURITY.md](SECURITY.md).
