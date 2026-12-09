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

/** An answer of GitHub that says no, and what the warning says about it. */
interface Refusal {
  readonly body: unknown;
  readonly said: string;
  readonly status: number;
}

/** The variables that hold a token, and the token a comment is written with. */
interface TokenCase {
  readonly tokens: JobEnvironment;
  readonly used: string;
}

const OK = 200;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const UNAVAILABLE = 503;
const PERMISSION_HINT =
  "The job needs the permission `pull-requests: write`, and a pull request from a fork does not get it.";
const MISSING_HINT = `GitHub gives that answer as well for a repository, a pull request or an API address that does not exist: check that \`GITHUB_REPOSITORY\`, \`GITHUB_REF\` and \`GITHUB_API_URL\` name this pull request. ${PERMISSION_HINT}`;
const OUTAGE_HINT =
  "GitHub could not handle the request just now. Run the job again.";

// A GitHub that lists the comments and takes none: what a token without
// `pull-requests: write` meets in a public repository.
const readOnly: CallGitHub = async (call) => {
  const answer = await Promise.resolve(
    call.method === "GET"
      ? { body: [], headers: {}, status: OK }
      : {
          body: { message: "Resource not accessible by integration" },
          headers: {},
          status: FORBIDDEN,
        },
  );
  return answer;
};

// A GitHub that cannot be reached. The request is rejected with an error that
// says why, and keeps what Node.js threw as its cause.
const unreachable: CallGitHub = async () => {
  await Promise.resolve();
  throw new Error("The request got no answer: ENOTFOUND.", {
    cause: new TypeError("fetch failed"),
  });
};

describe("commentOnPullRequest with a token", () => {
  it.each<TokenCase>([
    { tokens: { GITHUB_TOKEN: "general" }, used: "general" },
    {
      tokens: { GITHUB_TOKEN: "general", NEXT_ROUTES_LOCKFILE_TOKEN: "own" },
      used: "own",
    },
    // A secret that does not exist gives an empty variable.
    {
      tokens: { GITHUB_TOKEN: "general", NEXT_ROUTES_LOCKFILE_TOKEN: "" },
      used: "general",
    },
  ])("writes with the token $used out of $tokens", async ({ tokens, used }) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await commentThrough(DRIFT_REPORT, github.call, { ...JOB, ...tokens });

    expect(github.calls.map((call) => call.token)).toStrictEqual([used, used]);
  });
});

describe("commentOnPullRequest without a token it can send", () => {
  it.each(["", undefined])("warns when the token is %o", async (token) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_TOKEN: token,
      NEXT_ROUTES_LOCKFILE_TOKEN: token,
    });

    expect(recorded.errors()).toBe(
      `${WARNING} No token is set. With the action of next-routes-lockfile, its \`token\` input is empty: name a secret that exists, or leave the input out to use the token of the job. When the step runs the command itself, give it \`NEXT_ROUTES_LOCKFILE_TOKEN: \${{ github.token }}\` in its \`env\`.\n`,
    );
    expect(github.calls).toHaveLength(0);
  });

  // Such a token cannot be sent, and the error about it would show the token.
  it.each(["to ken", "token\n", "\ttoken", "tökén"])(
    "warns without a request when the token is %o",
    async (token) => {
      expect.hasAssertions();

      const github = fakeGitHub();
      const recorded = await commentThrough(DRIFT_REPORT, github.call, {
        ...PULL_REQUEST,
        NEXT_ROUTES_LOCKFILE_TOKEN: token,
      });

      expect(recorded.errors()).toBe(
        `${WARNING} The token has a character that no token has, such as a space or a line break. Check how the step sets it.\n`,
      );
      expect(github.calls).toHaveLength(0);
    },
  );
});

describe("commentOnPullRequest that GitHub refuses", () => {
  it.each<Refusal>([
    { body: {}, said: `403. ${PERMISSION_HINT}`, status: FORBIDDEN },
    { body: {}, said: `404. ${MISSING_HINT}`, status: NOT_FOUND },
    {
      body: { message: "Resource not accessible by integration" },
      said: `403 (Resource not accessible by integration). ${PERMISSION_HINT}`,
      status: FORBIDDEN,
    },
    { body: undefined, said: `503. ${OUTAGE_HINT}`, status: UNAVAILABLE },
  ])(
    "says $said when GitHub answers $status with $body",
    async ({ body, said, status }) => {
      expect.hasAssertions();

      const github = githubThatAnswers({ body, headers: {}, status });
      const recorded = await commentThrough(DRIFT_REPORT, github);

      expect(recorded.errors()).toBe(`${WARNING} GitHub answered ${said}\n`);
    },
  );

  it("names the permission when a token may only read", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(DRIFT_REPORT, readOnly);

    expect(recorded.errors()).toBe(
      `${WARNING} GitHub answered 403 (Resource not accessible by integration). ${PERMISSION_HINT}\n`,
    );
  });
});

describe("commentOnPullRequest when GitHub cannot be reached", () => {
  it("reports why a request got no answer, and leaves the run alone", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(DRIFT_REPORT, unreachable);

    expect(recorded.errors()).toBe(
      `${WARNING} The request got no answer: ENOTFOUND.\n`,
    );
  });
});
