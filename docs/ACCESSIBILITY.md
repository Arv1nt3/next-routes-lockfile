# Accessibility

We aim to make route changes understandable without relying on color, symbols or animation. This covers the command line, GitHub Action reports and documentation for next-routes-lockfile.

## Read a route change

The CLI runs on Node.js 22.12.0 or later with Next.js 16.2.0 or later. We test on Linux, macOS and Windows.

- The text report labels differences as `added`, `removed` or `changed`. For a changed route, the recorded value comes first and the new value comes second.
- To turn off color, set the environment variable `NO_COLOR=1` and unset `FORCE_COLOR` before running the check.
- For structured output, run `npx next-routes-lockfile check --json`. The [JSON report](reports.md#json-output) goes to standard output and build logs go to standard error.
- In GitHub Actions, the [job summary](reports.md#github-annotations-and-job-summaries) can omit rows from a long report. Open the check step's log for the full list of changes.

Terminals and screen readers can announce symbols and tables differently. We have not verified screen reader support across these environments.

## Read the demo without animation

The README animation may play automatically. In the demo, the pricing page starts reading a currency cookie. The Next.js build succeeds, but `/pricing` now renders on each request. The lockfile still says it is static. The check reports the change and exits with code `1`.

## Report a barrier

[Open an accessibility issue](https://github.com/Arv1nt3/next-routes-lockfile/issues/new?template=feature_request.yml&title=Accessibility%20feedback). Tell us what you were trying to do, what got in the way and what would help. If useful, include your terminal, browser or assistive technology. A text description is enough.

Issues are public. Omit personal information, private paths, credentials and full build logs. For security concerns, [report a vulnerability privately](../SECURITY.md#reporting-a-vulnerability).
