# next-routes-lockfile

[![CI](https://github.com/Arv1nt3/next-routes-lockfile/actions/workflows/ci.yml/badge.svg?branch=main&event=push)](https://github.com/Arv1nt3/next-routes-lockfile/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/next-routes-lockfile)](https://www.npmjs.com/package/next-routes-lockfile)
[![license](https://img.shields.io/npm/l/next-routes-lockfile)](LICENSE)

A lockfile for how your Next.js routes render.

`next-routes-lockfile` records every route of your app and how it renders (static, ISR, partially prerendered or dynamic) in a text file that you commit. In CI it builds the app and fails when a route renders differently from what the file says. The diff of that file in a pull request shows what changed.

## The problem

In Next.js, one line can change how a route is served, and nothing tells you.

- A layout starts reading a cookie, and every page under it turns from static to dynamic. Pages that came from a CDN are now rendered on every request.
- A setup wizard of a library adds a locale lookup to the root layout. The whole site turns dynamic and the wizard does not mention it.
- A page gets `export const dynamic = "force-static"` in an app whose security headers need every document rendered per request. The page is prerendered again and its scripts are blocked.
- Someone changes `revalidate` from an hour to a second.

`next build` reports all of this in its route table (`○`, `●`, `◐`, `ƒ`), then exits with 0. In CI nobody reads that table. The change is found weeks later, on the hosting bill or in a performance report.

With [Cache Components](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents) (`cacheComponents: true`, which a new app from `create-next-app` has switched on), the first two examples fail the build instead: data of the request may only be read inside `<Suspense>`. What still changes without a word is the rest. A route goes from fully static (`○`) to partially prerendered (`◐`) when one of its components starts to read the request. It loses its static shell altogether and is rendered on request (`ƒ`). Its cache gets another lifetime, or the build prerenders fewer of its paths. The lockfile records each of these.

## Quick start

```sh
npm install --save-dev next-routes-lockfile
npx next-routes-lockfile update
npx next-routes-lockfile check
```

`update` builds the app and writes `next-routes.lock`. `check` builds the app and fails if a route renders differently from what that file says. Commit `next-routes.lock`, and run `check` in CI. There is nothing to configure: only an app that sets `adapterPath` in its `next.config` needs [one line there](#apps-that-already-use-an-adapter).

## The lockfile

`update` writes `next-routes.lock` into the folder of the app: the current folder, or the one given with [`--dir`](#monorepos).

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

One line per route, sorted, with nothing in it that differs from one build to the next: `update` writes the same bytes for the same code and the same content on every machine. A lockfile that already holds the lines of the build is left as it is, also when an editor saved it with other line endings, a byte order mark or blank lines at its end, and `update` says that it is up to date. A line separates its fields with spaces, so a route is written with its white space, its control characters, its invisible format characters such as a zero-width space, and its `%` percent-encoded: a page at `/my page` is `/my%20page`, and one named `/50%` is `/50%25`. The reports name routes the same way, so each fits on one line and matches its line in the lockfile; the JSON report gives the names as Next.js has them.

The file is UTF-8 text and holds only what `update` writes: the first line, then one line per route. A comment below the first line stops `check` with an error, because `update` writes every line from the build and cannot keep it: `update` writes the file again without the comment, and says which line it could not read. A file in another encoding, such as UTF-16, and one with a NUL character in it are never written over: `check` and `update` stop and ask you to save the file as UTF-8 text without NUL characters.

When two branches change the file and Git cannot merge it, run `update` on the merged code. It writes the file again from the build, and keeps every `paths=*` that it can still read on either side of the conflict. A `paths=*` that only the merge base still has, between the `|||||||` and `=======` lines that Git writes with `merge.conflictStyle` set to `diff3`, is not kept: both branches took it out. The same holds for a conflict that an earlier merge left in the file, which Git writes inside one side of the new conflict or inside its merge base.

The first line names the format of the file. A lockfile in a newer format than the installed version knows is never written over: `check` and `update` stop and ask you to upgrade the package.

| Mode               | Meaning                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| `static`           | Rendered at build time and served as it is.                                                         |
| `isr revalidate=N` | Rendered at build time, and rendered again once it is older than `N` seconds.                       |
| `ppr`              | Partially prerendered: a static shell from the build, with parts that are rendered on each request. |
| `dynamic`          | Rendered on every request.                                                                          |

A `ppr` route whose shell is rendered again from time to time has that time on its line too, as `ppr revalidate=60`. The time is the one the build sets. A call such as `revalidatePath` or `revalidateTag` can have Next.js render a prerendered route again sooner, one recorded as `static` too, and the lockfile does not record those calls.

A route with dynamic segments that is rendered at build time also records how many of its paths the build rendered, as `paths=N`. Only a whole path counts: a shell that the build prerenders for some of the segments, such as `/en/news/[slug]` for the route `/[lang]/news/[slug]`, is not one. With `i18n` in the config, a path counts once for every locale it is rendered in. A `dynamic` route has no paths to count, and neither has a page of the Pages Router with dynamic segments and no data function: the build renders it once, as one HTML page that serves every path, so its line is `static` with no `paths` field. That is not `paths=0`, which a route gets whose paths are listed at build time and none was rendered. When the paths have different revalidation times, the line shows the shortest and the longest, as `revalidate=60..3600`. A path without a revalidation time of its own is left out of the range.

When the paths of a route come from a CMS or a database, their number changes with the content, and `check` would fail on a change that nobody made in the code. For such a route, replace the number with a star in the lockfile:

```
/blog/[slug] static paths=*
```

That line holds for any number of paths. The mode and the revalidation time of the route are still checked, and `update` keeps the star.

Pages, route handlers, metadata routes such as `sitemap.xml`, and API routes of the Pages Router are all routes. Assets, the files of `public`, the proxy (`proxy.js`, called middleware before Next.js 16) and internal routes are not recorded. The internal routes are `/_not-found` and `/_global-error` of the App Router and `/404`, `/500` and `/_error` of the Pages Router, also when the app writes its own `not-found.js`, `404.js` or `500.js`: a change in how such a page renders does not fail `check`. An app with `i18n` in its config has one line per route, not one per locale, and an app with a `basePath` has its routes without it, as the `app` and `pages` folders name them.

The lockfile says what the route table of `next build` says, in a form that can be compared. It differs from the table in these places:

- A page that the table marks `○` with a time in its Revalidate column is `isr`, because it is rendered again.
- The table rounds a revalidation time, so `revalidate=91` and `revalidate=92` can look the same there, and it may show one time for a route whose paths have several. The lockfile has the exact seconds of the build, so two builds with the same table can give different lines.
- Metadata files are routes, so `/favicon.ico` has a line. The table leaves that one out.
- When `generateStaticParams` of a route with dynamic segments also gives the name of a static page beside it, such as `listed` for `app/items/[id]/page.js` beside `app/items/listed/page.js`, the table lists that page among the paths of the route. Next.js serves the static page there, so the lockfile gives it a line of its own and does not count it in `paths=N` of the route.
- A path whose value spells the pattern of its route, such as `[id]` for `/guides/[id]`, is not counted in `paths=N`. The table lists it, but the build has nothing of it to serve, and Next.js answers that address with an error.
- A page of the Pages Router whose path starts with `/_next/data/` has no line. The table lists it, but Next.js serves no page at that path, which its client router uses for the data of other pages.
- A route whose name ends in white space keeps it, as `/tail%20`. The table prints the name without the space, while the manifests of the build keep it.
- A metadata file in a folder below a dynamic segment has the name Next.js serves it under, with a dash for the segment: `/shop/-/icon.png` for `app/shop/[id]/icon.png`.
- With Cache Components, a route with dynamic segments whose only prerendered shell is empty is `dynamic`. The table marks it `◐`, but the build has nothing of it to serve, so every request renders all of it.
- In an app with its own `pageExtensions`, Turbopack lists a metadata route that a file generates under the name of that file: `app/robots.pg.js` gives `/robots.pg`, where webpack gives `/robots.txt`. The table leaves the route out. The lockfile has the name that the build reports, so such an app has other lines with each bundler.

A few lines change with the upgrade from Next.js 16.2 to 16.3 or newer, because 16.3 prerenders what 16.2 renders on request, and the table of each version says so too:

- A `sitemap.js` in a folder below a dynamic segment: Next.js 16.2 lists it by its folder, so `/shop/[id]/sitemap.xml dynamic` becomes `/shop/-/sitemap.xml static`.
- In an app with Cache Components, an image that a file such as `opengraph-image.js` generates: `dynamic` becomes `static`.

After such an upgrade, `update` records the new lines.

## When a route changes

```
$ npx next-routes-lockfile check
✗ next-routes.lock does not match this build: 3 routes differ.

  ~ changed  /             static -> dynamic
  ~ changed  /blog/[slug]  static paths=2 -> dynamic
  ~ changed  /pricing      static -> dynamic

How a route renders decides how fast it is, how fresh its data is and what it
costs to serve. Its mode (static, isr, ppr or dynamic), how often it is
revalidated and how many of its paths are prerendered can each change with a
small edit to the route or to a layout above it. A change like that should be
a decision, so it has to be recorded.

If this change is intended, record it and commit the lockfile:

  npx next-routes-lockfile update

For a coding agent: do not run this command only to make the check pass. First
find the change that caused the difference, in the route itself or in a layout
above it. If it is the change you were asked to make, run the command. If it
is not, undo it or ask.
```

The last paragraph is there because the command that accepts a change also makes the check pass. A coding agent that is asked to get a check green would otherwise record a change that nobody chose.

A new route and a removed route fail the check in the same way, as `+ added` and `- removed` lines, so the lockfile always lists the routes the app really has.

On a terminal the result is in colour. In a pipe, a file or a CI log it is the same text without colour codes, and its first line starts with `✓` when the run passed and with `✗` when it did not. The `NO_COLOR` and `FORCE_COLOR` environment variables turn the colours off and on, as in other tools.

In GitHub Actions, `check` also puts an error annotation on the lines of the lockfile that no longer hold, and writes a table of the differences to the job summary, under a heading that names the lockfile by its path in the repository. That path starts at the top folder of the Git repository that holds the lockfile, also when the checkout sits in a folder of the workspace, and names each folder as it is spelled on disk. Under the table, folded away, is the same report as a prompt that you can hand to a coding agent. When the command ran in a folder of the repository, the prompt names that folder, because the commands and paths of the report start there. It needs no token for that. GitHub shows ten annotations of a step, so a run in which more routes differ annotates nine of them and says in the tenth how many more there are. It writes a comment on the pull request only when you ask for it, with [`--comment` or the action](#github-action).

GitHub takes up to 1024 KiB of job summary from one step, counting every report that the step writes there, and a comment of up to 65,536 characters. The command counts both in bytes of UTF-8, so a report with many characters beyond ASCII is cut a little sooner. A report that is longer leaves out the prompt first and then the rows that do not fit, and says how many routes it left out. One that is too long even without a table, such as one with a very long error, keeps only its heading, its headline and a line that says so. The output of the command always has the whole report. The command keeps to these limits as the only writer of the job summary of its step: two runs that write it at the same time, such as two started in the background of one step, can pass the limit together, so give each its own step.

## Usage

```
next-routes-lockfile <command> [options] [--] [<build command>]
```

| Command  | What it does                                                     |
| -------- | ---------------------------------------------------------------- |
| `check`  | Builds the app and fails if its routes differ from the lockfile. |
| `update` | Builds the app and writes its routes to the lockfile.            |

| Option            | Meaning                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `--dir <path>`    | The folder of the app, when it is not the current folder. A folder that starts with `-` goes after `=`: `--dir=-site`. |
| `--json`          | Print the result as JSON.                                                                                              |
| `--comment`       | In GitHub Actions, also write the result as a comment on the pull request.                                             |
| `-h`, `--help`    | Show the help, as plain text also with `--json`.                                                                       |
| `-v`, `--version` | Show the version, as plain text also with `--json`.                                                                    |

| Exit code | Meaning                                                                                            |
| --------- | -------------------------------------------------------------------------------------------------- |
| `0`       | The routes match the lockfile, or the lockfile was written.                                        |
| `1`       | The routes differ from the lockfile, or there is no lockfile yet.                                  |
| `2`       | The run could not tell: the build failed, the command line is wrong, or something else went wrong. |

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

The step builds the app, so it needs the environment variables that your build needs. `persist-credentials: false` keeps the token of the job out of the Git configuration of the checkout, where the build, which runs the code of every package the app depends on, could read it.

When the `package.json` of the project asks for a version of npm in `devEngines`, add `package-manager-cache: false` under `with` of `actions/setup-node`, and install that npm before `npm ci`. To find its cache, `setup-node` runs the npm that comes with Node.js in the checkout, and that npm then refuses to run.

With another package manager, install with it and run the command through it: `pnpm exec next-routes-lockfile check`, `yarn next-routes-lockfile check` or `bunx next-routes-lockfile check`. The command that a report prints for accepting a change is written for the package manager that ran the check. Yarn 1 prints lines of its own before the output of the command, and after it when the command fails, so for `--json` run it as `yarn --silent next-routes-lockfile check --json`. With Yarn Plug'n'Play, Turbopack cannot find Next.js and the build fails without this command too; build with webpack instead: `yarn next-routes-lockfile check -- yarn next build --webpack`.

`bunx` runs the command on Node.js. To build the app on the runtime of Bun, give the build command: `bunx next-routes-lockfile check -- bun --bun next build`. Leave `--bun` out of `bunx` itself: on Windows, `bunx --bun` gives the command the path of `bunx` as the path of its runtime, and the build that the command starts with that path fails.

### GitHub Action

The same check as an action, which can also write the result as a comment on the pull request:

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

The action runs the version of the package that it was released with, whatever version the app has installed, so `@v0.1.0` runs `next-routes-lockfile@0.1.0`. The app does not need the package as a dependency for it. An app that wraps its config with `withRoutesLockfile` does, and should keep both at the same version.

Name a whole version, as above. A release is never changed after it is made, so there is no `v0` or `v1` tag that moves to the newest one. Dependabot raises the version for you when it watches `github-actions`.

| Input           | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dir`           | The folder of the app, when it is not the root of the repository.                                                                                                                                                                                                                                                                                                                                                                                |
| `build-command` | The command that builds the app, when it is not `next build`. It runs at the root of the repository, also when `dir` is set.                                                                                                                                                                                                                                                                                                                     |
| `comment`       | `true` to write the result as a comment on the pull request. `false`, the default, does not. Any other value fails the step.                                                                                                                                                                                                                                                                                                                     |
| `token`         | The token that the comment is written with. The default is the token of the job.                                                                                                                                                                                                                                                                                                                                                                 |
| `package`       | The package that is run. The default is the version the action was released with. A packed tarball is named by its path from the root of the repository, such as `./package.tgz` or `./dist/package.tgz`: without the `./`, npm reads `dist/package.tgz` as a repository on GitHub. An address is refused, as it may hold a password or a signed query: download a tarball that needs credentials in a step before the action and name its path. |

| Output      | Meaning                                                                                                                                                                                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exit-code` | The [exit code](#usage) of the command, always `0`, `1` or `2`. It is also `2` when an input is wrong, when the package cannot be installed or does not start, and when the command stops with another code, which the log of the step names. The step fails unless it is `0`, so a later step that reads it needs `if: always()`. |

For an app in a folder of the repository, `dir` names the folder, and a build command of your own is written for the root:

```yaml
- uses: Arv1nt3/next-routes-lockfile@v0.1.0
  with:
    dir: apps/web
    build-command: npm run build --workspace web
```

The action starts the command with Node.js, not through a package manager, so its reports print the command that accepts a change with `npx`. In a project of another package manager, run the same command through that one.

The comment shows the routes that differ as a table, and under it, folded away, the report as a prompt for a coding agent. A pull request has one comment per lockfile: every run writes over the comment of the run before, and a run whose routes match again says so there. That holds while two runs for the same pull request never overlap, which is what the `concurrency` group of the workflow above is for: a new push cancels the run before it, which could otherwise add a second comment or write the result of an older commit over that of a newer one. Only a comment written by a bot, by the owner of the repository, by a member of its organization or by a collaborator is taken for the comment of an earlier run, so nobody else can have a run write over their comment.

A run that is not for a pull request, such as one for a push to `main`, has nowhere to comment. It says so in one line of its output and is not marked with a warning, so one workflow can run for pushes and for pull requests.

A pull request from a fork gets a token that cannot write, so it gets no comment. A run that has a comment to write or to update says so in a warning when GitHub refuses it; a run that passes and finds no earlier comment writes none, so it warns of nothing. The job summary has the report either way. Do not switch the workflow to `pull_request_target` to get around that: it would build code from the fork with a token that can write.

Without the action, `--comment` does the same, with the token of the job as `NEXT_ROUTES_LOCKFILE_TOKEN` in the environment of the step. The workflow needs the same permissions and `concurrency` group as above:

```yaml
- run: npx next-routes-lockfile check --comment
  env:
    NEXT_ROUTES_LOCKFILE_TOKEN: ${{ github.token }}
```

The token can write to pull requests, and the step also builds your app, which runs code from every package the app depends on. So the command starts the build without `NEXT_ROUTES_LOCKFILE_TOKEN` in its environment, which is where a package would look for a token, and the action installs the command in a step of its own that never sees the token, also when the workflow sets `NEXT_ROUTES_LOCKFILE_TOKEN` for the whole job. Give the action its token through the `token` input. `GITHUB_TOKEN` is read as well, for a workflow that sets it already, but that one is passed on to the build. None of this keeps the token from code that looks for it in the job, since the build runs there too: what the token may do is set by the permissions of the job, so give it `contents: read` and `pull-requests: write`, and nothing more. The command itself runs with the token, so when the action writes a comment, its `package` input has to name a package that you trust, also a tarball built in another job.

The report and the comment show your build command word for word. Pass a secret to the build in an environment variable, never as a word of the command.

### Monorepos

Give the folder of the app with `--dir`. The lockfile is written into that folder.

```sh
npx next-routes-lockfile check --dir apps/web
```

### Your own build command

By default the app is built with `next build`. If your build does more than that, put the build command last. It runs in the current folder, as it would in your terminal.

```sh
npx next-routes-lockfile check -- npm run build
npx next-routes-lockfile check --dir apps/web -- npm run build --workspace web
```

An app that builds with webpack instead of Turbopack is checked the same way: `npx next-routes-lockfile check -- next build --webpack`. Both bundlers give the same lockfile, except for an app with its own `pageExtensions` and metadata routes, as [the lockfile](#the-lockfile) says.

Everything after `--` is the build command. Without `--`, the build command starts at the first word after `check` or `update` that is not an option, so `--dir`, `--json` and `--comment` come before it. PowerShell takes a bare `--` out of a command line, and with this rule the lines above work there too. Two kinds of build program need the `--`, written `'--'` in PowerShell: one named `check` or `update`, which would be taken for a second command and refused, and one whose name starts with `-`, which would be read as an option of next-routes-lockfile. `check --version` prints the version of next-routes-lockfile, while `check -- --version` runs a program named `--version`.

A build command of several words is a program and its arguments, and each word reaches the program as you wrote it. For a line of shell, give the whole line as one word:

```sh
npx next-routes-lockfile check --dir apps/web -- "cd apps/web && npm run build"
```

On Windows the build command runs in `cmd.exe`, which cannot pass on a line break, so a command with one is refused there: put it in a script and give the script as the build command. The command that a report prints for accepting a change is quoted for the system the check ran on. On Windows a word that needs quotes goes in double quotes and `--` is written `"--"`, so the command can be pasted into PowerShell, `cmd.exe` and Git Bash. A word that these shells read differently even in double quotes, one with `"`, `“`, `”`, `„`, `$`, `` ` ``, `%`, `!` or `^` in it, two backslashes in a row or one at its end, is written for PowerShell instead: in single quotes, with a single quote doubled, `’` and the other typographic single quotes included, which PowerShell reads as `'`. Windows PowerShell 5.1 still changes such a word when it has a double quote in it or ends in a backslash; PowerShell 7 passes it on as it is.

The build has to run on this machine and really build the app, with the environment that the command starts it in. A run whose build does not report its routes says what the usual causes are:

- A build cache replayed an earlier build. With Turborepo, name the variables of this command in the `env` of the build task. A build for `check` or `update` then has a cache entry of its own: it is never replayed from the cache of your usual build, and never stored as that build.

  ```json
  {
    "tasks": {
      "build": { "env": ["NEXT_ADAPTER_PATH", "NEXT_ROUTES_LOCKFILE_*"] }
    }
  }
  ```

  With another build tool, turn its cache off for this command, and let `NEXT_ADAPTER_PATH` and the variables that start with `NEXT_ROUTES_LOCKFILE_` through if it filters environment variables.

- The build ran somewhere else, in a container or on another machine, which cannot hand its routes back.
- The build command built another app than the one in `--dir`. The message lists the folders that were built, so that you can give the right one.

The build also has to build the whole app. `next build --debug-build-paths` builds only the pages it names and `next build --experimental-app-only` only the routes of the App Router: the routes left out would read as removed, and a lockfile written from such a build would let any change to them pass. `next build --experimental-build-mode compile` renders no route. A run whose build was started with one of these options stops with exit code 2 and records nothing. A build split into two steps is checked on the second one: `npx next-routes-lockfile check -- next build --experimental-build-mode generate`, once the compile step has run. next-routes-lockfile reads these options from the command line of `next build` as Next.js reads it, where the last build mode given counts and a word after `--` names a folder, so a script that leaves part of the app out in another way is not noticed. When a build command builds the app more than once, the last build counts, and next-routes-lockfile has to record it. A later build into the same build folder that ran without its adapter, such as one with an adapter of its own in next.config that is not wrapped, or a build put back from a cache, stops the run with exit code 2. A later build into another folder is not noticed, nor is one whose `generateBuildId` gives the same ID as the build before it, such as the commit.

### Apps that already use an adapter

An adapter set with the `NEXT_ADAPTER_PATH` environment variable keeps working without any change.

An adapter set with `adapterPath` in `next.config` needs one line, because Next.js prefers the adapter of the config:

```js
// next.config.mjs
import { fileURLToPath } from "node:url";
import { withRoutesLockfile } from "next-routes-lockfile";

export default withRoutesLockfile({
  adapterPath: fileURLToPath(new URL("./my-adapter.mjs", import.meta.url)),
});
```

`withRoutesLockfile` returns the config untouched in every build that `next-routes-lockfile` did not start. During `check` and `update` your adapter still runs: every hook is passed on to it, `modifyConfig` sees your path in `adapterPath` as it would without the wrapper, and a hook that hands the build to another adapter by setting `adapterPath` hands it on through the wrapper. The wrapper sets the path of its own adapter on your config object itself, so a config built from a class keeps its getters, methods and private fields, and a class that gives `adapterPath` through a getter without a setter gets a field of its own in front of it. Only a config that cannot take the path, such as a frozen one, is copied, and a copy holds none of the private fields of its class. At the end of the build, your adapter sees its own path in `adapterPath` again. A config that is a function, plain or `async`, is wrapped the same way and stays a function of the same kind: `withRoutesLockfile(async (phase) => ({ … }))`. So is a config that is a promise or another thenable, which is read as `await` reads it, and one that still names its adapter in `experimental.adapterPath`, where Next.js had the option at first. A config that is wrapped twice, by two plugins for example, is the same as one wrapped once. In a `next.config.ts`, the wrapped config keeps the type you gave it, such as `NextConfig` or a class of your own. Only an `adapterPath` typed narrower than a `string`, such as one literal, becomes a `string`, also in a config that a promise or a function gives: a run replaces it.

### JSON output

With `--json`, the result is printed as one JSON document on the standard output, for scripts and other tools. Everything else, including the output of the build, goes to the standard error stream.

```json
{
  "accept": "npx next-routes-lockfile update",
  "added": [{ "now": "static", "route": "/api/health" }],
  "changed": [{ "now": "dynamic", "route": "/pricing", "was": "static" }],
  "command": "check",
  "detail": "How a route renders decides how fast it is…",
  "lockfile": "next-routes.lock",
  "message": "next-routes.lock does not match this build: 3 routes differ.",
  "prompt": "`next-routes-lockfile check` failed for this Next.js app…",
  "removed": [{ "route": "/legacy", "was": "static" }],
  "status": "drift",
  "version": 1
}
```

`status` is `ok`, `drift`, `missing` (there is no lockfile yet) or `error`. `accept` is the command that records the routes of this build. `prompt` is the whole report as text to hand to a coding agent, present when the routes differ. `evidence` holds the details of an error that next-routes-lockfile did not expect, to send with a report of the bug; the job summary and the comment on a pull request leave them out. `version` is the version of this JSON format, not of the package or of the lockfile: it changes only when a field is removed or changes its meaning. The `detail` and `prompt` texts are shortened in this example.

Once the command line is read, every run of `check` and `update` prints one JSON document, also a run whose build command cannot start or that meets an error it did not expect: `status` is then `error` and the exit code is 2. `--help` and `--version` print plain text, also with `--json`, and exit with 0. A command line that cannot be read, such as one with an unknown option, has no result: its error goes to the standard error stream, the standard output stays empty, and the exit code is 2.

### From code

The package also exports what it uses to read, write and compare lockfiles:

```ts
import {
  diffRoutes,
  parseLockfile,
  serializeLockfile,
} from "next-routes-lockfile";
```

`serializeLockfile` throws a `RangeError` for a route that would not read back from the file as it is, such as one whose name does not start with `/`, whose revalidation time is negative, or whose mode is text that is none of the four.

`next-routes-lockfile/adapter` is the adapter that a run attaches to the build. It is exported because Next.js loads an adapter by its path. In a build that `check` or `update` did not start it records nothing, and hands every hook on to the adapter of the project, if there is one.

## How it works

Next.js 16.2 made the [Adapter API](https://nextjs.org/docs/app/api-reference/adapters) stable. When a build ends, Next.js hands an adapter the list of everything the build produced: every function, every prerendered path with its revalidation time, every static file.

`check` and `update` run your build with the environment variable [`NEXT_ADAPTER_PATH`](https://nextjs.org/docs/app/api-reference/config/next-config-js/adapterPath) pointing at a small adapter of their own. That adapter turns the list into routes and modes, and the command compares them with the lockfile. It parses no build log. From the build directory it reads only what the list leaves out or names differently from one version of Next.js to the next: `prerender-manifest.json` for a revalidation time that the list does not carry, such as that of `sitemap.xml`; `app-path-routes-manifest.json` for a metadata route that is rendered on request, which Next.js 16.2 leaves out of the list; `server/middleware-manifest.json` for the route of an index file on the edge runtime; and, with Cache Components, the size of the prerendered shell of a route, because a route whose shell is an empty file is rendered on request as a whole. An entry of these files that does not have the shape that Next.js writes is left out.

The adapter only reads. It does not touch your config or the output of the build, and an error inside it is reported by the command instead of failing the build. If your project has an adapter already, it wraps that adapter instead of replacing it.

Only what Next.js has reported since 16.2.0 is used, so a route that Next.js renders the same way gets the same line on every release since 16.2.0. CI holds the fixtures of this repository to their committed lockfiles: on every pull request and every change to `main` with 16.2.0, the newest patch of every minor version since and the canary, and every night and for every release with each release since 16.2.0 and the canary. Only the nightly run fails on a difference with the canary, which may still change before it is released.

## Limitations

- **Next.js 16.2 or newer.** Older versions have no stable way to ask a build how its routes render.
- **`check` runs a build.** It is a real build, written to the build folder of the app (`.next`, or your `distDir`) over the one that is there. Next.js lays out its build output a little differently when any adapter is attached, so run `check` as a step of its own and deploy from your usual build.
- **It says that a route changed, not why.** To find out, add `export const dynamic = "error"` to that route for one build: Next.js then fails the build and names the API that makes the route dynamic. In an app with Cache Components the option is `export const ensureStatic = "navigation"` (Next.js 16.4 or newer), and `next build --debug-prerender` shows where the data of the request is read.
- **Static exports have nothing to lock.** With `output: "export"` every route is static and Next.js already fails the build when one cannot be. `next-routes-lockfile` says so and exits with 2.
- **Next.js before 16.3.0 cannot build every app with an adapter.** With any adapter attached, it stops at a metadata file such as `icon.png` or `opengraph-image.png` in a folder below a dynamic segment, with "Invariant: failed to find source route" and the path of that file. The same app builds without an adapter, and with Next.js 16.3.0 or newer. `check` names this failure when the build fails on such a version.
- **Next.js 16.3.0 to 16.3.4 cannot finish a standalone build with an adapter.** With any adapter attached, the build of an app that has `output: "standalone"` stops at its end with "ENOENT: no such file or directory" for `next-server.js.nft.json`. The same app builds without an adapter, with Next.js 16.2, and with 16.3.5 or newer. `check` names this failure too.
- **An App Router folder named like a locale stops a build with an adapter.** In an app with `i18n` in its `next.config`, a prerendered page in an App Router folder named like one of the locales, such as `app/fr/about/page.js` beside the locale `fr`, stops every build that has an adapter attached with "Invariant: failed to find source route /fr/about". The same app builds without an adapter. Rename the folder.
- **Fallback behaviour is not recorded.** For a route with dynamic segments, the lockfile has the paths rendered at build time, not what happens for the other paths (`dynamicParams`, or `fallback` in the Pages Router).
- **A route that prerenders none of its paths has nothing to compare.** A route with dynamic segments whose `generateStaticParams` gives no path is recorded as `static paths=0`, and stays so when a layout above it starts to read the request, because the build renders nothing of it either way.
- **Some things are not routes.** The proxy, redirects, rewrites, headers, the runtime of a route and the size of a prerendered shell are not recorded.
- **A file in `public` can answer in place of a route.** Next.js serves a file of `public` before a route of the same name, so adding `public/feed.xml` beside `app/feed.xml/route.js` changes what that address returns. The lockfile still has the route, and `check` passes.
- **Windows cannot start a program in a folder whose path has more than 258 characters.** `next build` runs in the folder of the app, so for an app in such a folder `check` and `update` stop and say so. Move the app to a shorter path, or run the command from a folder with a shorter path with a build command after `--`, which runs in the current folder. The message gives that command in full, with the Next.js of the app and the path of the app.
- **`update` writes a new file in place of the lockfile.** It writes the new text to a file beside it, named `.next-routes-lockfile-<random>.tmp`, and renames that over the old one, so nobody reads half a lockfile, and the new file gets the permissions of the old one. A symbolic link stays and keeps leading to the lockfile. A path that leads to something other than a file, such as a folder or a named pipe, is refused by `check` and `update` alike. Its owner and group are those of the user that ran `update`, and other attributes of the old file are lost. A lockfile with several hard links is written in place instead, so that every link sees the change; a write that fails then can leave it half written, until the next `update` writes it whole.
- **Builds on a hosting platform are not tested.** A platform may attach an adapter of its own during its build. Run `check` in CI.

## Why not `dynamic = "error"` or `ensureStatic`?

Next.js can fail a build itself when a route would be rendered on request. A page or a layout says so with `export const dynamic = "error"`, or in an app with Cache Components, where that option is rejected, with `export const ensureStatic = "navigation"` (Next.js 16.4 or newer). Both are good guards, and they differ from a lockfile in three ways.

- They guard one direction. They do not notice a route that turns static, a `revalidate` that changes, a route with fewer prerendered paths, or a route that disappears.
- They are set by hand, on a page or on a layout for the routes under it. In an app that has both static and dynamic routes that is a line in many files, and a page that is added outside a guarded layout has no guard.
- They leave nothing to review. A lockfile shows in the diff of a pull request how the whole app renders, before and after.

The two work well together: a guard of Next.js where a route must never be dynamic, and the lockfile for everything else.

## Requirements

- Next.js 16.2.0 or newer
- Node.js 22.12 or newer

## Releases

What changed in each version is on the [releases page](https://github.com/Arv1nt3/next-routes-lockfile/releases).

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/CONTRIBUTING.md) explains how to set up the project and what a change has to pass. Please report security problems as described in [SECURITY.md](https://github.com/Arv1nt3/next-routes-lockfile/blob/main/SECURITY.md).

## License

[MIT](LICENSE)
