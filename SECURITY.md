# Security policy

## Supported versions

Security fixes are released for the latest version.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately on GitHub: open the [Security tab](https://github.com/Arv1nt3/next-routes-lockfile/security) of this repository and choose **Report a vulnerability**. The report is visible only to you and the maintainers.

Include what you can of the following:

- the version of `next-routes-lockfile` and of Next.js
- what an attacker can do, and what they need for it
- steps or a small project that shows the problem

You can expect a first answer within a week. If the report is confirmed, a fix is released as soon as it is ready, and the advisory credits you unless you prefer otherwise.

## Scope

`next-routes-lockfile` runs during a build. It starts your build command, reads the list of outputs that Next.js reports, and reads and writes `next-routes.lock`. It makes no network requests and has no runtime dependencies.
