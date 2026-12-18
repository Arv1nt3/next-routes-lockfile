# Privacy notice

This notice covers the `next-routes-lockfile` CLI, its GitHub Action and requests for support. The tool runs on your machine or CI runner. It has no built-in telemetry and sends no build reports to the maintainer.

## What the CLI reads and writes locally

The CLI starts your build and reads the lockfile, build manifests, adapter output and generated files. It uses temporary files for route information, build identifiers, paths and diagnostics. Cleanup can fail, so use an isolated runner for sensitive builds.

`update` writes route names, rendering modes, revalidation intervals and path counts to `next-routes.lock`. Review the file before committing it. A route name or a local path can identify a person or reveal a private feature.

## What can leave the runner

- **Installation and builds.** The Action installs the CLI from your configured npm registry by default. You can supply a local archive. Your package manager, Next.js, plugins and application can make their own network requests. See [npm's privacy policy](https://docs.npmjs.com/policies/privacy/) if you use the public registry.
- **Job output.** CI logs can contain paths, build arguments and errors. Annotations and job summaries can show route names, lockfile paths and changes even when PR comments are off. Anyone with access to those reports may see them. Review logs, JSON and generated prompts before sharing them.
- **Pull request comments.** Comments are off by default. With `comment: true` or `--comment`, the CLI can read existing comments, including text, IDs and author details, to find its previous report. It may read the PR state and commit SHA and create or update a comment. A matching build can still trigger a lookup.

Comment requests send the token to the configured GitHub API. The default is `https://api.github.com`. Set `GITHUB_API_URL` only from trusted configuration. Use the [read-only workflow](docs/reports.md#read-only-workflow) for untrusted code. Review [token handling](SECURITY.md#credentials-and-reports) before enabling writes.

## Storage, deletion and contact

Your runner, repository and service providers determine where build files, logs and comments are stored and how long they remain available. Ask the repository or runner administrator to remove reports you cannot delete yourself. See the [GitHub privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement) for GitHub-hosted data.

The maintainer, [Alexandru Arvinte](https://github.com/Arv1nt3), receives information you choose to share for support. Public issues can expose your username, examples and correspondence. Email includes your address and message. The maintainer uses these details to respond and investigate the report. Public discussions may remain available after an issue closes.

For private questions or requests about your information, email [oss@alexandruarvinte.com](mailto:oss@alexandruarvinte.com). Identify the relevant report by URL or date. Leave out credentials, private logs and personal data unrelated to your request.
