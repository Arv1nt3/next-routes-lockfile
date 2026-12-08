import { DRIFT_REPORT, MATCH_REPORT } from "./report.fixtures.js";
import { commentOnPullRequest, markerOf } from "./comment.js";
import { describe, expect, it, vi } from "vitest";
import {
  fakeGitHub,
  githubThatAnswers,
  githubThatLists,
} from "./comment.fixtures.js";
import type { CallGitHub } from "./github-api.js";
import type { RecordedSystem } from "../cli/system.fixtures.js";
import type { Report } from "./report.js";
import { buildThatRecords } from "../build/project.fixtures.js";
import path from "node:path";
import { recordSystem } from "../cli/system.fixtures.js";
import { summarize } from "./github.js";

vi.setConfig({ testTimeout: 1000 });

type Environment = RecordedSystem["system"]["environment"];

interface Listing {
  readonly comments: unknown;
}

interface Refusal {
  readonly status: number;
}

const CWD = path.resolve("shop");
const LOCKFILE = path.join(CWD, "next-routes.lock");
const MARKER = markerOf("next-routes.lock");
const COMMENTS = "https://api.github.com/repos/acme/shop/issues/7/comments";
const WARNING =
  "::warning title=next-routes-lockfile::Could not comment on the pull request.";
const PAGE_SIZE = 100;
const LAST_PAGE = 10;
const LAST = -1;
const UNAVAILABLE = 503;

// What a job of pull request 7 of acme/shop has in its environment.
const PULL_REQUEST = {
  GITHUB_REF: "refs/pull/7/merge",
  GITHUB_REPOSITORY: "acme/shop",
  GITHUB_TOKEN: "token-of-the-job",
};

// A GitHub that cannot be reached.
const unreachable: CallGitHub = async () => {
  await Promise.resolve();
  throw new TypeError("fetch failed");
};

// Comments on the pull request through a stand-in for GitHub, and gives the
// system back to look at what it printed.
const comment = async (
  report: Report,
  github: CallGitHub,
  environment: Environment = PULL_REQUEST,
): Promise<RecordedSystem> => {
  const recorded = recordSystem(CWD, buildThatRecords(), environment);
  await commentOnPullRequest(report, LOCKFILE, { ...recorded.system, github });
  return recorded;
};

describe("commentOnPullRequest outside a pull request", () => {
  it.each<Environment>([
    {},
    { GITHUB_REF: "refs/heads/main", GITHUB_REPOSITORY: "acme/shop" },
    { GITHUB_REF: "refs/pull/7/merge" },
  ])("asks nothing of GitHub and says nothing in %o", async (environment) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await comment(DRIFT_REPORT, github.call, environment);

    expect(github.calls).toHaveLength(0);
    expect(recorded.errors()).toBe("");
  });
});

describe(commentOnPullRequest, () => {
  it("writes the report as a comment under a hidden mark", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await comment(DRIFT_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      `<!-- next-routes-lockfile next-routes.lock -->\n${summarize(DRIFT_REPORT)}`,
    ]);
    expect(github.calls.at(LAST)).toMatchObject({
      method: "POST",
      token: "token-of-the-job",
      url: COMMENTS,
    });
    expect(recorded.errors()).toBe("");
  });

  it("writes over the comment of an earlier run", async () => {
    expect.hasAssertions();

    const github = fakeGitHub(["Looks good to me.", `${MARKER}\nold`]);
    await comment(DRIFT_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      "Looks good to me.",
      `${MARKER}\n${summarize(DRIFT_REPORT)}`,
    ]);
    expect(github.calls.at(LAST)).toMatchObject({
      method: "PATCH",
      url: "https://api.github.com/repos/acme/shop/issues/comments/2",
    });
  });

  it("leaves the comment about another lockfile alone", async () => {
    expect.hasAssertions();

    const other = `${markerOf("apps/docs/next-routes.lock")}\nold`;
    const github = fakeGitHub([other]);
    await comment(DRIFT_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      other,
      `${MARKER}\n${summarize(DRIFT_REPORT)}`,
    ]);
  });
});

describe("commentOnPullRequest when the routes match", () => {
  it("writes nothing when no earlier comment says otherwise", async () => {
    expect.hasAssertions();

    const github = fakeGitHub(["Looks good to me."]);
    await comment(MATCH_REPORT, github.call);

    expect(github.bodies()).toStrictEqual(["Looks good to me."]);
    expect(github.calls.map((call) => call.method)).toStrictEqual(["GET"]);
  });

  it("writes over an earlier comment, which no longer holds", async () => {
    expect.hasAssertions();

    const github = fakeGitHub([`${MARKER}\nold`]);
    await comment(MATCH_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      `${MARKER}\n${summarize(MATCH_REPORT)}`,
    ]);
  });
});

describe("commentOnPullRequest in other places", () => {
  it("uses the API of a GitHub Enterprise server", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await comment(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_API_URL: "https://github.example.com/api/v3",
    });

    expect(github.calls.at(LAST)).toMatchObject({
      url: "https://github.example.com/api/v3/repos/acme/shop/issues/7/comments",
    });
  });

  it("marks the comment with the path of the lockfile in the repository", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await comment(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_WORKSPACE: path.dirname(CWD),
    });

    expect(github.bodies().join("")).toContain(
      "<!-- next-routes-lockfile shop/next-routes.lock -->\n",
    );
  });
});

describe("commentOnPullRequest on a long pull request", () => {
  it("finds its comment on a later page", async () => {
    expect.hasAssertions();

    const others = Array.from({ length: PAGE_SIZE }, () => "Looks good to me.");
    const github = fakeGitHub([...others, `${MARKER}\nold`]);
    await comment(DRIFT_REPORT, github.call);

    expect(github.bodies().at(LAST)).toContain(summarize(DRIFT_REPORT));
    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "GET",
      "PATCH",
    ]);
  });

  it("stops looking after ten pages and writes a new comment", async () => {
    expect.hasAssertions();

    const page = Array.from({ length: PAGE_SIZE }, () => ({ body: "", id: 0 }));
    const github = githubThatLists(page);
    await comment(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      ...Array.from({ length: LAST_PAGE }, () => "GET"),
      "POST",
    ]);
  });
});

describe("commentOnPullRequest with an answer it cannot read", () => {
  it.each<Listing>([
    { comments: {} },
    { comments: ["text", { body: 7, id: 1 }, { body: MARKER }] },
  ])("takes $comments for no comment of its own", async ({ comments }) => {
    expect.hasAssertions();

    const github = githubThatLists(comments);
    await comment(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "POST",
    ]);
  });
});

describe("commentOnPullRequest that cannot comment", () => {
  it.each(["", undefined])("warns when the token is %o", async (token) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await comment(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_TOKEN: token,
    });

    expect(recorded.errors()).toBe(
      `${WARNING} \`GITHUB_TOKEN\` is not set. Give the step the token of the job in its \`env\`.\n`,
    );
    expect(github.calls).toHaveLength(0);
  });

  it.each<Refusal>([{ status: 403 }, { status: 404 }])(
    "names the permission when GitHub answers $status",
    async ({ status }) => {
      expect.hasAssertions();

      const github = githubThatAnswers({ body: {}, status });
      const recorded = await comment(DRIFT_REPORT, github);

      expect(recorded.errors()).toBe(
        `${WARNING} GitHub answered ${String(status)}. The job needs the permission \`pull-requests: write\`, and a pull request from a fork does not get it.\n`,
      );
    },
  );
});

describe("commentOnPullRequest when GitHub is not well", () => {
  it("reports a refusal by its status", async () => {
    expect.hasAssertions();

    const github = githubThatAnswers({ body: undefined, status: UNAVAILABLE });
    const recorded = await comment(DRIFT_REPORT, github);

    expect(recorded.errors()).toBe(`${WARNING} GitHub answered 503.\n`);
  });

  it("reports why a request got no answer, and leaves the run alone", async () => {
    expect.hasAssertions();

    const recorded = await comment(DRIFT_REPORT, unreachable);

    expect(recorded.errors()).toBe(`${WARNING} fetch failed\n`);
  });
});
