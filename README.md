# next-routes-lockfile

[![CI](https://github.com/Arv1nt3/next-routes-lockfile/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/Arv1nt3/next-routes-lockfile/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/next-routes-lockfile)](https://www.npmjs.com/package/next-routes-lockfile)
[![license](https://img.shields.io/npm/l/next-routes-lockfile)](LICENSE)

A lockfile for how your Next.js routes render.

In the App Router without Cache Components, a layout starts reading cookies and a dozen pages switch from static rendering to rendering on every request. Or a page that revalidated once an hour starts revalidating every second. Both builds can succeed.

Commit `next-routes.lock` and run `check` in CI to catch those changes, added and removed routes, and changes in the number of paths generated at build time.

## Quick start

Use Node.js 22.12 or newer and Next.js 16.2.0 or newer. From your app folder, run the following commands. If your Next.js config already sets an adapter, [wrap the config](#apps-that-already-use-an-adapter) before the first build.

```sh
npm install --save-dev --save-exact next-routes-lockfile@0.1.0
npx next-routes-lockfile update
npx next-routes-lockfile check
```

Each command after installation runs a full build. Review the file written by `update` and commit it. From then on, use `check` to compare builds. Run `update` again only when you want to accept the differences.

## The lockfile

```
# next-routes-lockfile format 1
/ static
/account dynamic
/api/health static
/blog/[slug] static paths=2
/dashboard ppr
/docs/[...parts] dynamic
/feed.xml isr revalidate=3600
/products/[id] isr revalidate=60 paths=3
```

| Mode                | Meaning                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| `static`            | Prerendered at build time.                                                                       |
| `isr revalidate=60` | A cached response becomes eligible for revalidation after 60 seconds.                            |
| `ppr`               | A prerendered shell with parts rendered on request. The shell can also have a revalidation time. |
| `dynamic`           | Rendered on request.                                                                             |

A revalidation time gives no refresh deadline. For several numeric times, the file records the shortest and longest, as in `revalidate=60..3600`. Changes inside the range can pass unnoticed.

`paths=2` means the build generated two complete paths. It says nothing about which two or what happens for other paths. If a CMS controls the count, edit the row to accept any count while still checking mode and revalidation.

```
/blog/[slug] static paths=*
```

`update` keeps the star only while the same route has a count. Review it after renames, deletions and mode changes. If a merge makes the origin of a wildcard unclear, resolve the conflict by hand and run `npx next-routes-lockfile update`.

Read [the lockfile guide](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/lockfile.md) for merge recovery, route names, path counts, Pages Router and metadata exceptions, and differences from the Next.js build table.

## When a route changes

```
$ npx next-routes-lockfile check
✗ next-routes.lock does not match this build: 3 routes differ.

  ~ changed  /             static -> dynamic
  ~ changed  /blog/[slug]  static paths=2 -> dynamic
  ~ changed  /pricing      static -> dynamic
```

Check the route and its layouts first. For App Router without Cache Components, `export const dynamic = "error"` can expose unexpected request data. With Cache Components, inspect Suspense boundaries and run `npx next build --debug-prerender` to locate blocking access. For Pages Router, check `getServerSideProps`, `getStaticProps` and `getStaticPaths`.

The full report includes the command to record an intended change and instructions for coding agents. Review the cause before accepting it.

## Usage

```
next-routes-lockfile <command> [options] [--] [<build command>]
```

| Option            | Meaning                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `--dir <path>`    | The folder of the app, when it is not the current folder. Use `--dir=-site` for a leading dash. |
| `--json`          | Print the result as JSON.                                                                       |
| `--comment`       | In GitHub Actions, also write the result as a comment on the pull request.                      |
| `-h`, `--help`    | Show the help, as plain text also with `--json`.                                                |
| `-v`, `--version` | Show the version, as plain text also with `--json`.                                             |

| Exit code | Meaning                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| `0`       | The routes match or the update succeeded.                                         |
| `1`       | Routes differ or the lockfile is missing.                                         |
| `2`       | A usage error, build failure or other problem prevented the comparison or update. |

### Monorepos and custom builds

`--dir` selects the app and its lockfile. A custom build runs from the working directory. Use the same bundler, framework version, environment and content inputs as CI.

```sh
npx next-routes-lockfile check --dir apps/web
npx next-routes-lockfile check --dir apps/web -- npm run build --workspace web
npx next-routes-lockfile check -- next build --webpack
```

Keep options before the build command. See the [build guide](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/builds.md) for Windows quoting, other package managers, build caches and split builds.

### Apps that already use an adapter

An adapter configured only through `NEXT_ADAPTER_PATH` needs no config change. If your config sets `adapterPath` or `experimental.adapterPath`, install the package in the app and wrap the final config after plugins have selected the adapter.

```js
// next.config.mjs
import { fileURLToPath } from "node:url";
import { withRoutesLockfile } from "next-routes-lockfile";

export default withRoutesLockfile({
  adapterPath: fileURLToPath(new URL("./my-adapter.mjs", import.meta.url)),
});
```

The wrapper accepts objects, factories and promises. Ordinary builds receive the original input. During recording, keep the selected adapter path intact. Rewriting or normalizing the path can prevent the recorder from identifying the selected adapter. Keep the CLI and wrapper on the same release.

See [adapter delegation and TypeScript limits](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/builds.md#adapter-delegation) for how hooks, config factories and complex types behave.

### In CI

```yaml
# .github/workflows/routes.yml
name: Routes
on:
  pull_request:
  push:
    branches: [main]

jobs:
  routes:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx next-routes-lockfile check
```

Use the same environment as your build. The checkout step keeps credentials out of Git configuration. If `devEngines` requires a specific npm version, set `package-manager-cache: false` under `actions/setup-node` and install the required npm before `npm ci`.

### GitHub Action

Use the read-only example above for untrusted code. In a trusted project, the Action can also comment on pull requests. The following example gives the job permission to write comments.

```yaml
# .github/workflows/routes.yml
name: Routes
on:
  pull_request:
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  routes:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - uses: Arv1nt3/next-routes-lockfile@v0.1.0
        with:
          comment: true
```

The Action runs `next-routes-lockfile@0.1.0` by default, independently of any project installation. If your app imports the wrapper, install the matching version there too.

Use a complete release tag. If your repository requires commit pins, resolve each tag in the example, including checkout and setup-node, to its verified 40-character commit SHA. Review the pinned workflow code before granting write access.

| Input           | Meaning                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dir`           | App folder relative to the workspace. Defaults to the workspace.                                                                                            |
| `build-command` | Shell command run from the workspace, including when `dir` is set. Defaults to a Next.js build of the app.                                                  |
| `comment`       | Set to `true` to comment. Defaults to `false`. Any other value fails the step.                                                                              |
| `token`         | Token for comments. Defaults to the job token.                                                                                                              |
| `package`       | An exact stable version such as `next-routes-lockfile@0.1.0` or a verified local archive such as `./dist/package.tgz`. URLs and network shares are refused. |

The step fails for a nonzero result. Its `exit-code` output is `0`, `1` or `2`. Input, install and launch failures and unexpected exit codes give `2`. To inspect the output after failure, use `if: always()` on the next step.

With the repository checked out at the workspace root, a monorepo build can run from that root. If checkout uses `path: source`, include `source/` in `dir` and relative archive paths, and start your command in that folder, for example `cd source && npm run build --workspace web`.

```yaml
- uses: Arv1nt3/next-routes-lockfile@v0.1.0
  with:
    dir: apps/web
    build-command: npm run build --workspace web
```

Use the same verified archive locally when recording a change. Check the working directory and command in the report.

A failed check can create a comment. A clean check can update one. Only give write access to jobs where you trust the entire build. The package, build and report share a job. Keep secrets out of build arguments. Use a separate writable file for the job summary. Read the step log for private failure details. See [comment permissions, limits and recovery](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md) and the [security policy](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/SECURITY.md).

### JSON output

Use `npx next-routes-lockfile check --json` to read one JSON document on stdout. Build output goes to stderr. Read `status` first. The [JSON reference](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md#json-output) covers optional fields, status values, help and usage errors.

### From code

Parse a baseline, compare it with build data and serialize a candidate without invoking Next.js.

```ts
import {
  diffRoutes,
  parseLockfile,
  serializeLockfile,
  type Route,
} from "next-routes-lockfile";

const locked = parseLockfile(
  "# next-routes-lockfile format 1\n/blog/[slug] static paths=*\n",
);
const built: Route[] = [
  {
    mode: "isr",
    paths: 3,
    revalidate: { min: 60, max: 60 },
    route: "/blog/[slug]",
  },
];

if (locked.ok) {
  const diff = diffRoutes(locked.routes, built);
  console.log(diff.changed); // The mode and interval changed.
  console.log(serializeLockfile(built));
} else {
  console.error(locked.problem.line, locked.problem.reason);
}
```

- `parseLockfile(text)` returns either `{ ok: true, routes }` or `{ ok: false, problem }`. The problem has a one-based `line`, a `reason` and a `kind` of `content`, `conflict`, `format` or `encoding`.
- `diffRoutes(locked, built)` compares by exact route name. `added` follows build order. `removed` and `changed` follow baseline order and each change has `was` and `now`. A wildcard on the left accepts any reported count. Duplicate names on either side throw `RangeError`.
- `serializeLockfile(routes)` sorts the supplied rows and appends a final newline. Duplicates and fields that cannot round-trip throw `RangeError`. It does not merge an existing file or preserve its wildcards.

See the [format rules](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/lockfile.md#route-values) for valid names, counts and intervals.

## How it works

The CLI sets [`NEXT_ADAPTER_PATH`](https://nextjs.org/docs/app/api-reference/config/next-config-js/adapterPath) to load a recorder through the [Next.js Adapter API](https://nextjs.org/docs/app/api-reference/adapters). It reads adapter outputs, route manifests and shell files directly. The build log is for diagnostics.

The CLI checks the recording against the final build ID, route manifests and the state of reported shells. Prefer one complete build of the app per invocation. [How the recording is verified](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/builds.md#build-evidence) explains the limits.

## Limitations

- **Build output.** A check writes to the app's build folder. Attaching an adapter can change the layout of the output. Run a separate normal build for deployment.
- **Static export.** With `output: "export"` the build provides no routes to lock. The command exits with 2.
- **Empty parameter lists.** A route with no generated paths can keep the same line after a layout change. With Cache Components, returning an empty list can fail the build.
- **Route coverage.** The file omits internal error pages, assets, the proxy, rewrites, redirects, headers, runtime, shell size and fallback behavior. A matching file cannot establish URL reachability or which content wins a collision.
- **Framework differences.** Bundlers and Next.js versions can differ in metadata names, prerendering and whether the app builds. See [known build failures](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/builds.md#known-build-failures).
- **File replacement.** Run in a trusted directory with a single writer. Replacing a file can change ACLs and other metadata. Review [symlinks, permissions and concurrent writes](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/lockfile.md#file-replacement) before sharing a lockfile across directories.

## Releases

What changed in each version is on the [releases page](https://github.com/Arv1nt3/next-routes-lockfile/releases).

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/CONTRIBUTING.md) explains how to set up the project and what a change has to pass. Please report security problems as described in [SECURITY.md](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/SECURITY.md).

## License

[MIT](LICENSE)
