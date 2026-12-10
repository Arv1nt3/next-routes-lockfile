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

`next-routes-lockfile` runs during a build. It starts your build command, reads what Next.js reports about the build (its list of outputs and a few manifests in the build directory), and reads and writes `next-routes.lock`. In GitHub Actions it also writes annotations and the summary of the job. It has no runtime dependencies.

It makes one kind of network request, and only when asked: with `--comment`, or the `comment` input of the action, it calls the GitHub API at the address in `GITHUB_API_URL` to write its comment on the pull request, with the token that the workflow gives it. That address has to use HTTPS, except on the machine itself (`localhost`, `127.0.0.1` or `[::1]`), where a test server may answer over plain HTTP, and it may hold no user name, password, query or fragment. A message about a refused address shows no more of it than the scheme, the server and the port of a web address, and a message about a refused `GITHUB_REPOSITORY` does not show its value: either may hold a secret put in the wrong variable. The build that it starts does not get the token in `NEXT_ROUTES_LOCKFILE_TOKEN`. The action installs the command, and starts it once to check that it runs, in a step whose environment holds `NEXT_ROUTES_LOCKFILE_TOKEN` empty, also when the workflow sets it for the whole job. That step refuses a `package` input that is an address, which may hold a password or a signed query that npm would print, and its errors do not show the input. GitHub shows the inputs of an action in the log of the job, except a value that comes from a secret, so a tarball that needs credentials is downloaded in a step of its own and named by its path. The step that checks the routes runs the installed package with the token, so a workflow that writes comments has to name in the `package` input of the action only a package that it trusts.

The build runs in the same job as the report, as the same user. Code that the build runs, from a package the app depends on or from a pull request, can read what that user can read, print annotations of its own and write to the files of the job, as in any job that builds that code. What a token in the job may do is set by the permissions of the job, so give it only the ones it needs.

The report, and the comment on the pull request, show the build command word for word. Pass a secret to the build in an environment variable, never as a word of the command. The details of an error that next-routes-lockfile did not expect, which may name files of the machine or settings of the app, appear only in the output of the command, never in the job summary or the comment.
