import {
  JOB,
  PULL_REQUEST,
  WARNING,
  commentThrough,
} from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { fakeGitHub, githubThatAnswers } from "./comment.fixtures.js";
import type { CallGitHub } from "./github-api.js";
import { DRIFT_REPORT } from "./report.fixtures.js";
import type { JobEnvironment } from "./pull-request.fixtures.js";

vi.setConfig({ testTimeout: 1000 });

interface Refusal {
  readonly status: number;
}

/** The variables that hold a token, and the token a comment is written with. */
interface TokenCase {
  readonly tokens: JobEnvironment;
  readonly used: string;
}

const OK = 200;
const FORBIDDEN = 403;
const UNAVAILABLE = 503;

// A GitHub that lists the comments and takes none: what a token without
// `pull-requests: write` meets in a public repository.
const readOnly: CallGitHub = async (call) => {
  const answer = await Promise.resolve(
    call.method === "GET"
      ? { body: [], status: OK }
      : { body: {}, status: FORBIDDEN },
  );
  return answer;
};

// A GitHub that cannot be reached.
const unreachable: CallGitHub = async () => {
  await Promise.resolve();
  throw new TypeError("fetch failed");
};

describe("commentOnPullRequest with a token", () => {
  it.each<TokenCase>([
    { tokens: { GITHUB_TOKEN: "general" }, used: "general" },
    {
      tokens: { GITHUB_TOKEN: "general", NEXT_ROUTES_LOCKFILE_TOKEN: "own" },
      used: "own",
    },
  ])("writes with the token $used out of $tokens", async ({ tokens, used }) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await commentThrough(DRIFT_REPORT, github.call, { ...JOB, ...tokens });

    expect(github.calls.map((call) => call.token)).toStrictEqual([used, used]);
  });
});

describe("commentOnPullRequest that cannot comment", () => {
  it.each(["", undefined])("warns when the token is %o", async (token) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      NEXT_ROUTES_LOCKFILE_TOKEN: token,
    });

    expect(recorded.errors()).toBe(
      `${WARNING} No token is set. Give the step the token of the job as \`NEXT_ROUTES_LOCKFILE_TOKEN\` in its \`env\`.\n`,
    );
    expect(github.calls).toHaveLength(0);
  });

  it.each<Refusal>([{ status: 403 }, { status: 404 }])(
    "names the permission when GitHub answers $status",
    async ({ status }) => {
      expect.hasAssertions();

      const github = githubThatAnswers({ body: {}, status });
      const recorded = await commentThrough(DRIFT_REPORT, github);

      expect(recorded.errors()).toBe(
        `${WARNING} GitHub answered ${String(status)}. The job needs the permission \`pull-requests: write\`, and a pull request from a fork does not get it.\n`,
      );
    },
  );
});

describe("commentOnPullRequest with a token that may only read", () => {
  it("names the permission when GitHub does not take the comment", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(DRIFT_REPORT, readOnly);

    expect(recorded.errors()).toBe(
      `${WARNING} GitHub answered 403. The job needs the permission \`pull-requests: write\`, and a pull request from a fork does not get it.\n`,
    );
  });
});

describe("commentOnPullRequest when GitHub is not well", () => {
  it("reports a refusal by its status", async () => {
    expect.hasAssertions();

    const github = githubThatAnswers({ body: undefined, status: UNAVAILABLE });
    const recorded = await commentThrough(DRIFT_REPORT, github);

    expect(recorded.errors()).toBe(`${WARNING} GitHub answered 503.\n`);
  });

  it("reports why a request got no answer, and leaves the run alone", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(DRIFT_REPORT, unreachable);

    expect(recorded.errors()).toBe(`${WARNING} fetch failed\n`);
  });
});
