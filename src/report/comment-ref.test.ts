import { PULL_REQUEST, commentThrough } from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { DRIFT_REPORT } from "./report.fixtures.js";
import type { JobEnvironment } from "./pull-request.fixtures.js";
import { fakeGitHub } from "./comment.fixtures.js";

vi.setConfig({ testTimeout: 1000 });

const ON_PULL_REQUEST =
  "A comment is written in a job of a workflow that runs on `pull_request`.";
const BACKSLASH = "\\";

describe("commentOnPullRequest outside a pull request", () => {
  it.each([
    "refs/heads/main",
    "refs/tags/v1",
    "refs/pull/abc/merge",
    "refs/pull/0/merge",
    "refs/pull/01/merge",
    "refs/pull/7/",
    "refs/pull/7/merge/extra",
    "refs/pull/7/other",
    // A branch may be named like the ref of a pull request.
    "refs/heads/refs/pull/7/merge",
  ])("says in a plain line why it wrote no comment for %s", async (ref) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_REF: ref,
    });

    expect(github.calls).toHaveLength(0);
    expect(recorded.errors()).toBe(
      `No comment was written: unsupported pull request ref \`${ref}\`. ${ON_PULL_REQUEST}\n`,
    );
  });
});

describe("commentOnPullRequest with an unusual ref", () => {
  it("shows a character of the ref that does not show as itself", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_REF: "refs/heads/a\u{200B}b",
    });

    expect(recorded.errors()).toBe(
      `No comment was written: unsupported pull request ref \`"refs/heads/a${BACKSLASH}u200bb"\`. ${ON_PULL_REQUEST}\n`,
    );
  });

  it.each<JobEnvironment>([{}, { GITHUB_REF: "" }])(
    "says in a plain line why it wrote no comment in %o",
    async (environment) => {
      expect.hasAssertions();

      const github = fakeGitHub();
      const recorded = await commentThrough(
        DRIFT_REPORT,
        github.call,
        environment,
      );

      expect(github.calls).toHaveLength(0);
      expect(recorded.errors()).toBe(
        `No comment was written: \`GITHUB_REF\` is not set, so the pull request cannot be identified. ${ON_PULL_REQUEST}\n`,
      );
    },
  );
});

describe("commentOnPullRequest for pull_request_target", () => {
  it("does not use a privileged event even with an overridden merge ref", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_EVENT_NAME: "pull_request_target",
    });

    expect(github.calls).toHaveLength(0);
    expect(recorded.errors()).toContain("pull_request_target");
  });
});

describe("commentOnPullRequest without the address of the repository", () => {
  it.each<JobEnvironment>([
    { GITHUB_REPOSITORY: "" },
    { GITHUB_API_URL: "", GITHUB_REPOSITORY: "acme/shop" },
  ])("names the variable before any request in %o", async (variables) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      ...variables,
    });

    expect(github.calls).toHaveLength(0);
    expect(recorded.errors()).toMatch(
      /^::warning title=next-routes-lockfile::Could not comment on the pull request\. `GITHUB_(?:REPOSITORY|API_URL)` is empty, and it has to be .+ GitHub Actions sets it in every job: remove what changes it in the workflow\.\n$/u,
    );
  });
});
