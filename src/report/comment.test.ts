import { DRIFT_REPORT, MATCH_REPORT } from "./report.fixtures.js";
import {
  PULL_REQUEST,
  SHOP_DIR,
  commentThrough,
} from "./pull-request.fixtures.js";
import { commentOnPullRequest, markerOf } from "./comment.js";
import { describe, expect, it, vi } from "vitest";
import { fakeGitHub, githubThatLists } from "./comment.fixtures.js";
import type { JobEnvironment } from "./pull-request.fixtures.js";
import path from "node:path";
import { summarize } from "./github.js";

vi.setConfig({ testTimeout: 1000 });

interface Listing {
  readonly comments: unknown;
}

const MARKER = markerOf("next-routes.lock");
const COMMENTS = "https://api.github.com/repos/acme/shop/issues/7/comments";
const PAGE_SIZE = 100;
const LAST_PAGE = 10;
const LAST = -1;
// JSON has a value for "nothing" that this code never writes itself.
const NOTHING: unknown = JSON.parse("null");

describe("commentOnPullRequest outside a pull request", () => {
  it.each<JobEnvironment>([
    {},
    { GITHUB_REF: "refs/heads/main", GITHUB_REPOSITORY: "acme/shop" },
    // A branch may be named like the ref of a pull request.
    { GITHUB_REF: "refs/heads/refs/pull/7/merge", GITHUB_REPOSITORY: "a/b" },
    { GITHUB_REF: "refs/pull/7/merge" },
  ])("asks nothing of GitHub and says nothing in %o", async (environment) => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(
      DRIFT_REPORT,
      github.call,
      environment,
    );

    expect(github.calls).toHaveLength(0);
    expect(recorded.errors()).toBe("");
  });
});

describe(commentOnPullRequest, () => {
  it("writes the report as a comment under a hidden mark", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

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
    await commentThrough(DRIFT_REPORT, github.call);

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
    await commentThrough(DRIFT_REPORT, github.call);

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
    await commentThrough(MATCH_REPORT, github.call);

    expect(github.bodies()).toStrictEqual(["Looks good to me."]);
    expect(github.calls.map((call) => call.method)).toStrictEqual(["GET"]);
  });

  it("writes over an earlier comment, which no longer holds", async () => {
    expect.hasAssertions();

    const github = fakeGitHub([`${MARKER}\nold`]);
    await commentThrough(MATCH_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      `${MARKER}\n${summarize(MATCH_REPORT)}`,
    ]);
  });
});

describe("commentOnPullRequest in other places", () => {
  it("reads the whole number of the pull request", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_REF: "refs/pull/1234/merge",
    });

    expect(github.calls.at(LAST)).toMatchObject({
      url: "https://api.github.com/repos/acme/shop/issues/1234/comments",
    });
  });

  it("uses the API of a GitHub Enterprise server", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    await commentThrough(DRIFT_REPORT, github.call, {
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
    await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      GITHUB_WORKSPACE: path.dirname(SHOP_DIR),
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
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.bodies().at(LAST)).toContain(summarize(DRIFT_REPORT));
    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "GET",
      "PATCH",
    ]);
  });

  it("stops looking at the page that has its comment", async () => {
    expect.hasAssertions();

    const others = Array.from({ length: PAGE_SIZE }, () => "Looks good to me.");
    const github = fakeGitHub([`${MARKER}\nold`, ...others]);
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "PATCH",
    ]);
  });

  it("stops looking after ten pages and writes a new comment", async () => {
    expect.hasAssertions();

    const page = Array.from({ length: PAGE_SIZE }, () => ({ body: "", id: 0 }));
    const github = githubThatLists(page);
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      ...Array.from({ length: LAST_PAGE }, () => "GET"),
      "POST",
    ]);
  });
});

describe("commentOnPullRequest with an answer it cannot read", () => {
  it.each<Listing>([
    { comments: {} },
    { comments: [NOTHING, "text", { body: 7, id: 1 }, { body: MARKER }] },
    { comments: [{ body: `${MARKER}\nold`, id: "2" }] },
  ])("takes $comments for no comment of its own", async ({ comments }) => {
    expect.hasAssertions();

    const github = githubThatLists(comments);
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "POST",
    ]);
  });
});
