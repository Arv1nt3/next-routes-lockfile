# next-routes-lockfile

[![CI](https://github.com/Arv1nt3/next-routes-lockfile/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/Arv1nt3/next-routes-lockfile/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/next-routes-lockfile)](https://www.npmjs.com/package/next-routes-lockfile)
[![license](https://img.shields.io/npm/l/next-routes-lockfile)](LICENSE)

Catch changes in how Next.js renders your routes. Commit `next-routes.lock` and run `check` in CI. It reports added or removed routes, changes in rendering mode or revalidation time, and changes in the number of generated paths.

In the App Router without Cache Components, reading a currency cookie can make a static `/pricing` page render on every request. `next build` still succeeds, but `check` flags the change. Reading the cookie in a shared layout can affect several routes at once.

[Read the demo without animation](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/ACCESSIBILITY.md#read-the-demo-without-animation)

![After a successful Next.js build, next-routes-lockfile reports that /pricing changed from static to dynamic.](docs/next-routes-lockfile.gif)

## Quick start

Requires Node.js 22.12.0+ and Next.js 16.2.0+. Install the CLI as a **dev dependency** in your app. If your config already sets an adapter, [wrap the config](#apps-that-already-use-an-adapter) before running `update`.

```sh
npm install --save-dev --save-exact next-routes-lockfile@0.1.0
npx next-routes-lockfile update
npx next-routes-lockfile check
```

Both `update` and `check` run a full build. Review and commit the file written by `update`. In CI, run only `check`. Keep the same Next.js version, bundler, environment and content inputs. Use a separate normal build for deployment.

## When a route changes

```
$ npx next-routes-lockfile check
✗ next-routes.lock does not match this build: 3 routes differ.

  ~ changed  /             static -> dynamic
  ~ changed  /blog/[slug]  static paths=2 -> dynamic
  ~ changed  /pricing      static -> dynamic
```

Inspect the changed route and its layouts. If the change is intentional, use the `update` command from the local report so you keep the same app directory and build command. Review the diff and commit it with your code. See [diagnosing a change](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/lockfile.md#diagnosing-a-change) for App Router, Cache Components and Pages Router.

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

`paths=2` counts complete generated paths. Swapping one path for another can leave the count unchanged. When the count varies with your content, use `/blog/[slug] static paths=*` to keep checking the rendering mode and revalidation time.

`update` preserves the star while the same route has a count. Resolve ambiguous merge conflicts by hand. For multiple revalidation times, `revalidate=60..3600` records only the extremes. An interval sets no refresh deadline. See the [lockfile guide](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/lockfile.md).

## Usage

`next-routes-lockfile <command> [options] [--] [<build command>]`

- `check` compares the build with the lockfile. `update` writes a new baseline.
- `--dir <path>` selects the app and lockfile. Use `--dir=-site` for a leading dash.
- `--json` writes [one JSON result](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md#json-output) to stdout and build logs to stderr. Read `status` first.
- `--comment` asks `check` to post or update a [pull request comment](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md#pull-request-comments) in GitHub Actions.
- `-h` or `--help` and `-v` or `--version` print plain text even with `--json`.

| Exit | Result                                     |
| ---- | ------------------------------------------ |
| `0`  | Match, successful update, help or version  |
| `1`  | Routes differ or the lockfile is missing   |
| `2`  | Usage error, failed build or another error |

### Monorepos and custom builds

From the repository root, check `apps/web` with the default build or run the build script of the npm workspace named `web`. Custom commands run in the current directory. Put CLI options before `--`.

```sh
npx next-routes-lockfile check --dir apps/web
npx next-routes-lockfile check --dir apps/web -- npm run build --workspace web
```

From the app directory, use `npx next-routes-lockfile check -- next build --webpack` for webpack. The [build guide](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/builds.md) covers Windows quoting, other package managers, build caches and split builds.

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

The wrapper accepts objects, factories and promises. Keep the selected adapter path intact and the CLI and wrapper on the same release. See [adapter delegation and TypeScript limits](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/builds.md#adapter-delegation).

If your server loads this import after `npm ci --omit=dev`, install the package in the app with `npm install --save-prod --save-exact next-routes-lockfile@0.1.0` instead. A CLI used only during builds can stay in `devDependencies`.

## In CI

Add `npx next-routes-lockfile check` after `npm ci` in your build job. If it normally omits dev dependencies, use `npm ci --include=dev`. See the [CLI workflow](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md#read-only-workflow) for a complete example.

### GitHub Action

This workflow checks the routes with read-only permissions. It annotates changes and writes a job summary.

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
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - uses: Arv1nt3/next-routes-lockfile@v0.1.0
```

The Action runs `next-routes-lockfile@0.1.0` by default, independently of any project installation. If your app imports the wrapper, install the matching version there too.

The step fails for a nonzero result and exposes `exit-code`. If your repository requires commit pins, replace each tag with its verified 40-character commit SHA. See [Action inputs, monorepos and archives](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md#github-action-inputs).

Enable [pull request comments](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/docs/reports.md#pull-request-comments) only for **trusted builds**. They require write access. The package, build and report share the job's permissions. See [what the Action reads and shares](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/PRIVACY.md).

## From code

Parse, compare and serialize a lockfile without running Next.js.

```ts
import {
  diffRoutes,
  parseLockfile,
  serializeLockfile,
} from "next-routes-lockfile";

const locked = parseLockfile(
  "# next-routes-lockfile format 1\n/blog/[slug] static paths=*\n",
);
const page = { route: "/blog/[slug]", mode: "isr", paths: 3 } as const;
const built = [{ ...page, revalidate: { min: 60, max: 60 } }];

if (locked.ok) {
  console.log(diffRoutes(locked.routes, built).changed);
  console.log(serializeLockfile(built));
} else {
  console.error(locked.problem.line, locked.problem.reason);
}
```

- `parseLockfile(text)` returns either `{ ok: true, routes }` or `{ ok: false, problem }`. The problem has a one-based `line`, a `reason` and a `kind` of `content`, `conflict`, `format` or `encoding`.
- `diffRoutes(locked, built)` compares by exact route name. `added` follows build order. `removed` and `changed` follow baseline order and each change has `was` and `now`. A wildcard on the left accepts any reported count. Duplicate names on either side throw `RangeError`.
- `serializeLockfile(routes)` sorts rows and adds a final newline. Duplicates and fields that cannot round-trip throw `RangeError`. It writes the wildcards you supply. Only `update` carries wildcards forward from an existing file.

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

## Contributing

[Get support](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/SUPPORT.md) or [report a bug or request a feature](https://github.com/Arv1nt3/next-routes-lockfile/issues/new/choose). Report vulnerabilities privately using [SECURITY.md](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/SECURITY.md).

Maintained by [Arv1nt3](https://github.com/Arv1nt3). [Contributing](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/CONTRIBUTING.md) covers setup, tests and pull requests. See the [Code of Conduct](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/CODE_OF_CONDUCT.md) and [release notes](https://github.com/Arv1nt3/next-routes-lockfile/releases).

## License

The [MIT License](LICENSE) applies to the GitHub Action, CLI and library. It grants you permission to use, modify and distribute the software, subject to the notice requirements in the license.
