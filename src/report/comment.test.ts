import { BY_A_JOB, fakeGitHub, githubThatLists } from "./comment.fixtures.js";
import { DRIFT_REPORT, MATCH_REPORT } from "./report.fixtures.js";
import {
  PULL_REQUEST,
  SHOP_DIR,
  commentThrough,
} from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Report } from "./report.js";
import { commentOnPullRequest } from "./comment.js";
import { markerOf } from "./comment-text.js";
import path from "node:path";
import { summarize } from "./markdown.js";

vi.setConfig({ testTimeout: 1000 });

interface Listing {
  readonly comments: unknown;
}

/** Who GitHub says wrote a comment, and whether it is taken for an earlier one. */
interface Author {
  readonly association: string;
  readonly methods: readonly string[];
  readonly type: string;
}

const MARKER = markerOf("next-routes.lock");
// The comment of an earlier run.
const OLD = `${MARKER}\nold`;
// More than any report of these tests needs.
const ROOMY = Number.MAX_SAFE_INTEGER;

const summaryOf = (report: Report): string =>
  summarize(report, { file: "next-routes.lock", folder: "" }, ROOMY);
const COMMENTS = "https://api.github.com/repos/acme/shop/issues/7/comments";
const PAGE_SIZE = 100;
const LAST_PAGE = 100;
const TEN_PAGES = 10;
const LAST = -1;
// JSON has a value for "nothing" that this code never writes itself.
const NOTHING: unknown = JSON.parse("null");

describe(commentOnPullRequest, () => {
  it("writes the report as a comment under a hidden mark", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      `<!-- next-routes-lockfile next-routes.lock -->\n${summaryOf(DRIFT_REPORT)}`,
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

    const github = fakeGitHub(["Looks good to me.", OLD]);
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      "Looks good to me.",
      `${MARKER}\n${summaryOf(DRIFT_REPORT)}`,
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
      `${MARKER}\n${summaryOf(DRIFT_REPORT)}`,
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

    const github = fakeGitHub([OLD]);
    await commentThrough(MATCH_REPORT, github.call);

    expect(github.bodies()).toStrictEqual([
      `${MARKER}\n${summaryOf(MATCH_REPORT)}`,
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
    const github = fakeGitHub([...others, OLD]);
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.bodies().at(LAST)).toContain(summaryOf(DRIFT_REPORT));
    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "GET",
      "PATCH",
    ]);
  });

  it("stops looking at the page that has its comment", async () => {
    expect.hasAssertions();

    const others = Array.from({ length: PAGE_SIZE }, () => "Looks good to me.");
    const github = fakeGitHub([OLD, ...others]);
    await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "PATCH",
    ]);
  });

  it("looks through more than ten pages", async () => {
    expect.hasAssertions();

    const others = Array.from(
      { length: PAGE_SIZE * TEN_PAGES },
      () => "Looks good to me.",
    );
    const github = fakeGitHub([...others, OLD]);
    await commentThrough(DRIFT_REPORT, github.call);

    // The comment is the only one on the eleventh page.
    expect(github.calls.map((call) => call.method)).toStrictEqual([
      ...Array.from({ length: TEN_PAGES }, () => "GET"),
      "GET",
      "PATCH",
    ]);
  });

  it("warns, and adds no comment, when there are too many to look through", async () => {
    expect.hasAssertions();

    const page = Array.from({ length: PAGE_SIZE }, () => ({ body: "", id: 0 }));
    const github = githubThatLists(page);
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual(
      Array.from({ length: LAST_PAGE }, () => "GET"),
    );
    expect(recorded.errors()).toBe(
      "::warning title=next-routes-lockfile::Could not comment on the pull request. It has at least 10,000 comments, too many to look through for the comment of an earlier run, and a new comment could repeat that one. The job summary has the report.\n",
    );
  });
});

describe("commentOnPullRequest with an answer it cannot read", () => {
  it.each<Listing>([
    { comments: [NOTHING, "text", { ...BY_A_JOB, body: 7, id: 1 }] },
    { comments: [{ ...BY_A_JOB, body: MARKER }] },
    { comments: [{ ...BY_A_JOB, body: OLD, id: "2" }] },
    // A comment that does not say who wrote it.
    { comments: [{ body: OLD, id: 2 }] },
    { comments: [{ body: OLD, id: 2, user: "ghost" }] },
  ])("takes $comments for no comment of its own", async ({ comments }) => {
    expect.hasAssertions();

    const github = githubThatLists(comments);
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual([
      "GET",
      "POST",
    ]);
    expect(recorded.errors()).toBe("");
  });
});

describe("commentOnPullRequest and who wrote the earlier comment", () => {
  // Anyone can write a comment that starts with the mark.
  it.each<Author>([
    { association: "NONE", methods: ["GET", "PATCH"], type: "Bot" },
    { association: "OWNER", methods: ["GET", "PATCH"], type: "User" },
    { association: "MEMBER", methods: ["GET", "PATCH"], type: "User" },
    { association: "COLLABORATOR", methods: ["GET", "PATCH"], type: "User" },
    { association: "CONTRIBUTOR", methods: ["GET", "POST"], type: "User" },
    { association: "NONE", methods: ["GET", "POST"], type: "User" },
  ])(
    "asks $methods when a $type with the role $association wrote it",
    async ({ association, methods, type }) => {
      expect.hasAssertions();

      const github = githubThatLists([
        {
          author_association: association,
          body: OLD,
          id: 2,
          user: { type },
        },
      ]);
      await commentThrough(DRIFT_REPORT, github.call);

      expect(github.calls.map((call) => call.method)).toStrictEqual(methods);
    },
  );
});
