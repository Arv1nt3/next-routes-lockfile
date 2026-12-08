# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

The first release.

### Added

- `update` builds a Next.js app and writes how every route renders to `next-routes.lock`: `static`, `isr` with its revalidation time, `ppr` or `dynamic`, and the number of prerendered paths of a route with dynamic segments.
- `check` builds the app and fails when its routes differ from the lockfile. It lists every route that changed, was added or was removed, and prints the command that accepts the change.
- A route whose paths come from a CMS or a database can be recorded with `paths=*`, so that a change of content does not fail the check.
- Works without configuration in any app on Next.js 16.2 or newer, with the App Router and the Pages Router, a custom `distDir`, `i18n`, and apps in a monorepo (`--dir`).
- A custom build command can be given after `--`.
- An adapter that the project already uses keeps running. `withRoutesLockfile` covers an adapter set with `adapterPath` in `next.config`.
- In GitHub Actions, `check` annotates the lines of the lockfile and writes a job summary.
- The result is printed in colour on a terminal and as plain text everywhere else. Its first line starts with `✓` or `✗`.
- `--json` prints the result as JSON for scripts and other tools.
- `parseLockfile`, `serializeLockfile` and `diffRoutes` are exported for use from code.
