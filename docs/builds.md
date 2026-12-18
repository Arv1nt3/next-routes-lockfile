# Running the build

By default the CLI builds the whole app with `next build`. Use the same version of Next.js, bundler, content and build environment as your deployment. A hosting platform can add an adapter or change the build. Run the check in CI and deploy from your normal build.

## Package managers

Install the CLI alongside the app and use your package manager to run it.

| Manager | Command                                |
| ------- | -------------------------------------- |
| npm     | `npx next-routes-lockfile check`       |
| pnpm    | `pnpm exec next-routes-lockfile check` |
| Yarn    | `yarn next-routes-lockfile check`      |
| Bun     | `bunx next-routes-lockfile check`      |

When reproducing an Action result, use the same verified version or archive locally. The path `./node_modules/.bin/next-routes-lockfile` assumes an app-local install. With a hoisted dependency or Yarn Plug'n'Play, run the matching command above in the workspace that declares the package.

- With Yarn Classic, use `yarn --silent next-routes-lockfile check --json` to keep the manager's messages out of stdout.
- If a script has the same name as the CLI, modern Yarn can select the binary explicitly with `yarn run -B next-routes-lockfile check`.
- If Turbopack cannot find Next.js under Yarn Plug'n'Play, try a native build first. Test webpack with `yarn next-routes-lockfile check -- yarn next build --webpack`.
- `bunx` runs the CLI on Node.js. To use Bun for the build, run `bunx next-routes-lockfile check -- bun --bun next build`. On Windows, `bunx --bun` can report the path of `bunx` as the runtime and break the child build.

## Working directory and arguments

By default the app is built with `next build`. If your build does more than that, put the build command last. It runs in the current folder, as it would in your terminal.

```sh
npx next-routes-lockfile check -- npm run build
npx next-routes-lockfile check --dir apps/web -- npm run build --workspace web
```

The second example runs from the workspace root. It assumes the app in `apps/web` is an npm workspace named `web`.

Specify the app directory directly. Like Next.js, the CLI resolves `..` before following directory symlinks.

Keep CLI options before the build command. Everything after `--` belongs to the build. Without the separator, the CLI starts the build command at the first positional word after `check` or `update`.

- PowerShell can consume a bare `--`. Write `'--'` to pass it literally.
- A build program named `check`, `update` or starting with `-` needs the separator. On POSIX, `check --version` prints the CLI version, while `check -- --version build` asks to execute a program named `--version` with the argument `build`.

On POSIX systems the CLI starts a program with separate arguments directly. A single word is a shell command. Quote the whole line to use shell syntax.

```sh
npx next-routes-lockfile check --dir apps/web -- "cd apps/web && npm run build"
```

On Windows the CLI uses `cmd.exe`, including for batch files. It refuses line breaks. Batch files can parse arguments again and expand variables. Put complex quoting or shell operations in a script and pass its name. Use PowerShell 7 for suggested Windows commands. The same quoting can change meaning in Windows PowerShell 5.1, Git Bash or a command prompt.

On POSIX, Node.js can replace invalid UTF-8 bytes in arguments with U+FFFD. The CLI refuses arguments containing that character, including a literal U+FFFD. For a directory with that literal character, `cd` into the app and run `npx next-routes-lockfile check`. This requires a filesystem that can return the original bytes of the working directory. When the filesystem returns only text, as Yarn Plug'n'Play can, use UTF-8 names without U+FFFD and the physical path to the app.

## Build evidence

Build the whole app on the same machine and preserve the environment passed to the build. Check `--dir` if the command reports another app. A build on a different machine or in a container may be unable to return a recording.

If your build tool replays a cached result, disable caching for this step. With Turborepo, include the CLI variables in the build task's environment and cache key.

```json
{
  "tasks": {
    "build": { "env": ["NEXT_ADAPTER_PATH", "NEXT_ROUTES_LOCKFILE_*"] }
  }
}
```

Let `NEXT_ADAPTER_PATH` and environment variables starting with `NEXT_ROUTES_LOCKFILE_` reach Next.js if your build tool filters the environment.

An effective `--debug-build-paths` selection, `--experimental-app-only` or compile-only build cannot give a complete baseline. For a split build, compile first and run `npx next-routes-lockfile check -- next build --experimental-build-mode generate` for the generation step. The CLI checks the effective arguments of `next build`. A custom build can omit routes in ways those arguments do not reveal.

The recorder reads the functions, prerendered paths and files reported by Next.js. It uses the prerender manifest to associate generated paths with their routes, distinguish those paths from client data files and recover revalidation times. The middleware manifest helps identify routes that run on the Edge.

For App Router builds, the recorder checks the route declarations against the App source entries when available. It rejects missing declarations for known App builds, malformed entries and inconsistent source lists. It still relies on Next.js for the route names and rendering data.

The recorder writes its result in a new folder under the system temporary directory. If you override that directory, choose a writable location outside the app.

Before using the result, the CLI checks the final `BUILD_ID`, a digest of six manifest files and whether reported postponed shells are empty. The digest covers `prerender-manifest.json`, `routes-manifest.json`, `app-path-routes-manifest.json`, `server/app-paths-manifest.json`, `server/pages-manifest.json` and `server/middleware-manifest.json`. It distinguishes an absent file from an empty one.

Missing or changed evidence stops the update. A later unrecorded build in a different directory or one that reproduces all the same evidence can escape detection. Prefer one complete build of the app per invocation.

## Adapter delegation

Keep the CLI in `devDependencies` when only the build needs it. A static import in `next.config` must resolve whenever that config loads, even if the wrapper returns the original input. If you run `next start` after omitting dev dependencies and your config imports the wrapper, follow the [production installation instructions](../README.md#apps-that-already-use-an-adapter).

Export the wrapped config after applying plugins that choose your adapter. You can wrap an object, a factory (sync or async), a promise, or a config using the legacy `experimental.adapterPath`. In ordinary builds the wrapper returns the original input.

The wrapper redirects the selected path to `next-routes-lockfile/adapter`. The recorder delegates to the project's adapter. Hooks receive the project's path. If `modifyConfig` selects a different adapter for completion, the wrapper follows that handoff.

Each wrapped adapter gets a distinct spelling of the recorder path. Normalizing or rewriting the path after wrapping can make the selection ambiguous. When more than one Next.js installation could be loading your config, run the target app in a separate process.

A direct read of `process.env.NEXT_ADAPTER_PATH` during recording sees the recorder. If your config chooses a fallback adapter, use a wrapped factory and read `defaultConfig.adapterPath` from its second argument. Avoid choosing an adapter by inspecting the injected environment variable.

For predictable behavior, wrap a plain config as the last step. Plugins that depend on object identity, constructor behavior, non-enumerable fields or private class state may observe changes if the wrapper has to copy an object.

In TypeScript, type a replaceable path as `string` and prefer one non-generic factory signature. Literal paths can widen. The resulting type may lose a class's private brand, overloads or the relation between a generic argument and its return type. Avoid index signatures that require the old literal path.

## Known build failures

- A webpack build of an edge route handler on Next.js 16.5.1 with `"type": "module"` can fail with a missing client reference manifest even when built directly with `next build --webpack`.
- **Metadata under a dynamic segment.** Next.js 16.2 can stop an adapter build with `Invariant: failed to find source route` for a file such as `app/blog/[slug]/icon.png`. If the error matches, upgrade to 16.3.0 or later.
- **Standalone Turbopack builds.** With `output: "standalone"` and an adapter, Next.js 16.3.0 through 16.3.4 can fail with `ENOENT` for `next-server.js.nft.json`. Upgrade to 16.3.5 or later if this is the error. A version hint alone cannot identify the cause of a failed build.
- **Locale collisions.** An App Router folder named after a configured locale, such as `app/fr/about/page.js` beside the locale `fr`, can cause `Invariant: failed to find source route /fr/about` with an adapter. Rename the folder or review the locale configuration.
- **Long Windows paths.** The default build starts in the app folder. Windows can refuse to start it if that path exceeds 258 characters. Shorten the checkout path or use the suggested custom command from a shorter directory. First check whether your config reads files relative to the working directory.

The compatibility suite checks fixture lockfiles on supported Next.js releases and exercises the canary. It also checks for specific known Next.js failures. A test that confirms a known failure does not establish that the affected app builds successfully.
