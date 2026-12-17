# Security policy

## Supported versions

Security fixes are released for the latest version.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

To report it privately on GitHub, open the [Security tab](https://github.com/Arv1nt3/next-routes-lockfile/security) of this repository and choose **Report a vulnerability**. If this option is unavailable, contact the owner privately through a verified channel. Keep the details out of public discussions.

Remove secrets and private data from your example. Include what you can.

- the version of `next-routes-lockfile` and of Next.js
- what an attacker can do, and what they need for it
- steps or a small project that shows the problem

You can expect a first answer within a week. If the report is confirmed, a fix is released as soon as it is ready, and the advisory credits you unless you prefer otherwise.

## What runs and what it can access

The CLI starts your build, reads adapter output and files in the build directory, and reads or updates `next-routes.lock`. It can also write GitHub annotations and job summaries. The package has no runtime dependencies. Package installation, Next.js and your application may all use the network independently.

Use a trusted checkout, build command and installation of Next.js. The recorder checks build identity to catch stale or incomplete results. A build runs as the same user and can change the evidence, the lockfile, credentials or job files. It can also print its own workflow commands. Give untrusted contributions a separate read-only job without secrets. Do not execute pull request code with a privileged token.

## GitHub requests

Only `--comment` (or the Action's `comment` input) asks the CLI to contact GitHub. With a pull request ref, repository and token, even a clean result can list comments to find an earlier report. The CLI can check the current pull request revision and create or update a comment. These calls do not require `GITHUB_ACTIONS` to be set.

An absent `GITHUB_API_URL` selects `https://api.github.com`. An empty value is invalid. On GitHub Enterprise, set the API base explicitly. Control this URL, `GITHUB_REPOSITORY`, the ref, the SHA and the expected comment author through trusted job configuration. The selected server receives the bearer token. Only HTTPS endpoints without credentials, queries or fragments are accepted, except that local test servers on `localhost`, `127.0.0.1` or `[::1]` can use HTTP.

## Credentials and reports

The CLI removes `NEXT_ROUTES_LOCKFILE_TOKEN` from its build environment. The composite Action clears both this variable and `GITHUB_TOKEN` when installing and testing the tool, and clears `GITHUB_TOKEN` in the check step. The installed package itself receives the dedicated token when comments are enabled. Trust the package, its source and the pinned Action revision before granting that access. Other environment variables and credentials on disk remain accessible to code in the job.

Never put a credential in an argument, a package address, a path or an Action input displayed in logs. The Action takes an exact release or a local archive. Fetch a private artifact in a separate trusted step and verify its integrity before use.

Terminal output and JSON may include the build command, paths, settings and detailed errors. Shared summaries and comments omit custom build arguments and private error details, but can include route names, lockfile paths and rendering changes. Review logs and anonymize reports before sharing them.
