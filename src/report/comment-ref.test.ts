import { PULL_REQUEST, commentThrough } from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { DRIFT_REPORT } from "./report.fixtures.js";
import type { JobEnvironment } from "./pull-request.fixtures.js";
import { fakeGitHub } from "./comment.fixtures.js";

vi.setConfig({ testTimeout: 1000 });

const ON_PULL_REQUEST =
  "A comment is written in a job of a workflow that runs on `pull_request`.";

describe("commentOnPullRequest outside a pull request", () => {
  it.each([
    "refs/heads/main",
    "refs/tags/v1",
    "refs/pull/abc/merge",
    // A branch may be named like the ref of a pull request.
    "refs/heads/refs/pull/7/merge",
  ])("says why it wrote no comment for %s", async (ref) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_REF: ref,
    });

    expect(github.calls).toHaveLength(0);
    expect(recorded.errors()).toBe(
      `::warning title=next-routes-lockfile::No comment was written: the job runs for \`${ref}\`, not for a pull request. ${ON_PULL_REQUEST}\n`,
    );
  });

  it.each<JobEnvironment>([{}, { GITHUB_REF: "" }])(
    "says why it wrote no comment in %o",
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
        `::warning title=next-routes-lockfile::No comment was written: \`GITHUB_REF\` is not set, so this is not a job of a pull request. ${ON_PULL_REQUEST}\n`,
      );
    },
  );

  it("asks nothing of GitHub without a repository", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_REPOSITORY: undefined,
    });

    expect(github.calls).toHaveLength(0);
  });
});
