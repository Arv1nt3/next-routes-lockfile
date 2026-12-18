# Support

Start with the [quick start](README.md#quick-start) or the [GitHub Action example](README.md#github-action). The exit code tells you what to check next.

| Exit code | What to do                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`       | The command succeeded.                                                                                                                                                          |
| `1`       | Review the [route changes](docs/lockfile.md#diagnosing-a-change) or create a missing lockfile with `npx next-routes-lockfile update`. Commit only a baseline you have reviewed. |
| `2`       | Read the first error in the step log. Check your [build command and app directory](docs/builds.md) and the [Action inputs](docs/reports.md#github-action-inputs).               |

If you see a difference only in CI, compare the Next.js version, bundler, working directory and build inputs with the local run. A [known build failure](docs/builds.md#known-build-failures) can also prevent the check from completing.

## Get help

- [Report a bug](https://github.com/Arv1nt3/next-routes-lockfile/issues/new?template=bug_report.yml) with the CLI and Next.js versions, the Action ref if applicable, and a minimal example showing the expected and actual results.
- [Request a feature](https://github.com/Arv1nt3/next-routes-lockfile/issues/new?template=feature_request.yml) and describe the route or workflow you need to check.
- [Report a vulnerability privately](SECURITY.md#reporting-a-vulnerability). For personal data questions, see [Privacy](PRIVACY.md#storage-deletion-and-contact).

Issues are public. Replace private routes, paths and settings with examples. Never include a token or a complete build log. [Arv1nt3](https://github.com/Arv1nt3) maintains the project and handles support through the repository.
