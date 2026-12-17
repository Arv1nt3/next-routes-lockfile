# Reading and sharing reports

The CLI prints a successful check or detected differences on stdout. Errors go to stderr. A terminal can show color. Use `NO_COLOR` to suppress color or `FORCE_COLOR` to request it. A route added or removed appears as `+ added` or `- removed`. A change appears as `~ changed`.

## JSON output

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

The example shortens `detail` and `prompt`. Check `status` before consuming the arrays.

| Status    | Meaning                                                                           |
| --------- | --------------------------------------------------------------------------------- |
| `ok`      | The lock matches, or `update` completed. A successful update can include changes. |
| `drift`   | `check` found differences.                                                        |
| `missing` | `check` found no lockfile.                                                        |
| `error`   | The CLI could not establish a result.                                             |

- `added`, `changed` and `removed` are arrays. Without a comparison they are empty.
- `accept` appears when the report offers an update command. Read `detail` before using it, especially when a merge needs manual resolution.
- `prompt` accompanies a drift report. `detail`, `accept`, `prompt` and diagnostic `evidence` can be absent. Redact private data before sharing evidence.
- `version` identifies the JSON format independently of the package and lockfile versions.

A parsed run of `check` or `update` prints a result even when a build cannot start. In that case expect `status: "error"` and exit code 2.

Help and version requests print plain text and exit with 0, even with `--json`. A usage error such as an unknown option leaves stdout empty, writes to stderr and exits with 2.

## GitHub annotations and job summaries

In GitHub Actions, `check` annotates the lockfile when `GITHUB_ACTIONS=true`. Up to nine individual differences and a count of the rest fit in ten annotations. With ten or fewer differences, each gets an annotation. If `GITHUB_STEP_SUMMARY` is set, the CLI appends a report to the job summary. For a lockfile and working directory inside the job workspace, the collapsed prompt includes the working directory when it differs from the checkout root. Summaries and annotations need no comment token.

The CLI budgets 1,024 KiB per step summary and 65,536 UTF-8 bytes per comment. This includes earlier summary text or the comment marker.

- To fit, it drops the prompt, then table rows with a count of omissions.
- Extremely long headings or errors can leave only an abbreviated notice.
- If even that will not fit, the CLI warns and leaves the summary unchanged.

Give `GITHUB_STEP_SUMMARY` a distinct writable file. If it points at the lockfile, including through a symlink or hard link, the CLI warns and omits the summary. On Windows this includes named streams of the lockfile. Avoid dangling symlinks.

Use separate steps for concurrent checks. Two writers can both observe the same remaining space. Read the command output for the full result.

## Pull request comments

Use a job with `contents: read`, `pull-requests: write` and one concurrency group per pull request. See the [complete workflow example](../README.md#github-action). Without the Action, you can use the dedicated environment variable in a trusted job.

```yaml
- run: npx next-routes-lockfile check --comment
  env:
    NEXT_ROUTES_LOCKFILE_TOKEN: ${{ github.token }}
```

For a registry install, a suggested update names the exact Action package version. When the Action uses an archive, install the same verified file locally before using `./node_modules/.bin/next-routes-lockfile update`. Check the working directory in the report.

Shared reports leave out custom build arguments and private diagnostic evidence. The step log still has the local result. Check it before retrying. Do not pass secrets as command arguments.

For a lockfile outside the job workspace, the CLI uses an `external-` identifier with a SHA-256 digest in the report key. If the working directory or the lockfile is outside the workspace, shared reports omit the original directory argument and any private path in the update instructions. Keep the workspace layout stable across runs so that the same check updates the same comment.

A failing run can create a comment. A later clean run updates an existing report and creates nothing if there was no comment.

The CLI looks for the marker of this lockfile and the expected author, by default `github-actions[bot]`. For a different trusted writer, set `NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR` to that account's login. The writer must also be a bot, owner, member or collaborator. The CLI warns and leaves comments alone if the match is ambiguous, if all 100 pages of 100 comments are full or if a short page advertises another page.

Serialize jobs for each pull request. When `GITHUB_SHA` is present, the CLI checks the open pull request's current merge or head SHA immediately before writing. A push or another writer can still race the final request. Re-run the latest commit if a stale report remains.

A push without a pull request ref has nowhere to comment. Fork jobs generally have read-only tokens. If GitHub refuses a requested write, the CLI warns without changing the route check's exit code.

The CLI refuses to comment on `pull_request_target`. That event runs in the base repository's context. Checking out and building untrusted pull request code there can expose write access.

The CLI removes `NEXT_ROUTES_LOCKFILE_TOKEN` from the build environment. A direct CLI invocation can also read `GITHUB_TOKEN`, which it passes on to the build. Prefer the dedicated variable.

The Action clears both names during installation and clears `GITHUB_TOKEN` in its check step. The installed package, build and report still share a job. Scope permissions narrowly and never pass secrets as command arguments. See the [security policy](../SECURITY.md).
