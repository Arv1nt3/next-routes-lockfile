import { BY_A_JOB, fakeGitHub, githubThatLists } from "./comment.fixtures.js";
import { PULL_REQUEST, commentThrough } from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { CallGitHub } from "./github-api.js";
import { DRIFT_REPORT } from "./report.fixtures.js";
import { markerOf } from "./comment-text.js";

vi.setConfig({ testTimeout: 1000 });

const OLD = `${markerOf("next-routes.lock")}\nold`;
const OTHER = {
  author_association: "OWNER",
  body: OLD,
  id: 2,
  user: { login: "unrelated", type: "User" },
} as const;
const OWN = { ...BY_A_JOB, body: OLD, id: 1 } as const;
const PAGE_SIZE = 100;
const LAST = -1;
const OK = 200;

describe("comment ownership", () => {
  it("avoids a second post if the author's permissions have changed", async () => {
    expect.hasAssertions();

    const github = githubThatLists([{ ...OTHER, author_association: "NONE" }]);
    const recorded = await commentThrough(DRIFT_REPORT, github.call, {
      ...PULL_REQUEST,
      NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: OTHER.user.login,
    });

    expect(github.calls.map(({ method }) => method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toContain("NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR");
  });

  it.each([
    [OTHER, OWN],
    [OWN, OTHER],
  ])(
    "ignores another eligible writer beside its own comment %o",
    async (first, second) => {
      expect.hasAssertions();

      const github = githubThatLists([first, second]);
      const recorded = await commentThrough(DRIFT_REPORT, github.call);

      expect(github.calls.at(LAST)).toMatchObject({
        method: "PATCH",
        url: "https://api.github.com/repos/acme/shop/issues/comments/1",
      });
      expect(recorded.errors()).toBe("");
    },
  );

  it("preserves a marker copied by another bot", async () => {
    expect.hasAssertions();

    const github = githubThatLists([
      { ...OWN, user: { login: "other[bot]", type: "Bot" } },
      { ...OTHER, body: "unrelated" },
    ]);
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map(({ method }) => method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toContain("NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR");
  });

  it("detects duplicate markers spanning pages", async () => {
    expect.hasAssertions();

    const other = Array.from({ length: PAGE_SIZE }, () => "unrelated");
    const github = fakeGitHub([OLD, ...other, OLD]);
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map(({ method }) => method)).toStrictEqual([
      "GET",
      "GET",
    ]);
    expect(recorded.errors()).toContain("more than one comment");
  });
});

interface BrokenEntry {
  readonly value: unknown;
}

describe("a malformed comment", () => {
  it.each<BrokenEntry>([
    { value: { ...OTHER, body: false } },
    { value: { ...OTHER, user: { type: "User" } } },
    { value: { ...OTHER, user: { login: " ", type: "User" } } },
    { value: { ...OTHER, user: { login: "owner", type: "" } } },
  ])("rejects $value before changing an earlier comment", async ({ value }) => {
    expect.hasAssertions();

    const github = githubThatLists([OWN, value]);
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map(({ method }) => method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toContain("not a list of comments");
  });
});

interface HeadCase {
  readonly body: unknown;
  readonly methods: readonly string[];
  readonly warning: string;
  readonly ref: string;
}

const MERGE = "refs/pull/7/merge";
const HEAD = "refs/pull/7/head";
const UNCHANGED = {
  methods: ["GET"],
  warning:
    "::warning title=next-routes-lockfile::Could not comment on the pull request. The job does not match the current revision of an open pull request. Run the check on the latest commit.\n",
};
const WRITTEN = { methods: ["GET", "POST"], warning: "" };
const sha = "current";

const pullResponse =
  (fallback: CallGitHub, body: unknown, status = OK): CallGitHub =>
  async (request) => {
    const answer = await (request.url.endsWith("/pulls/7")
      ? Promise.resolve({ body, headers: {}, status })
      : fallback(request));
    return answer;
  };

describe("an unavailable pull request", () => {
  it("stops before patching when the revision cannot be verified", async () => {
    expect.hasAssertions();

    const github = fakeGitHub([OLD]);
    const forbidden = 403;
    const call = pullResponse(github.call, {}, forbidden);
    const recorded = await commentThrough(DRIFT_REPORT, call, {
      ...PULL_REQUEST,
      GITHUB_SHA: sha,
    });

    expect(github.calls.map(({ method }) => method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toContain("GitHub answered 403");
    expect(github.bodies()).toStrictEqual([OLD]);
  });
});

describe("comment revision", () => {
  it.each<HeadCase>([
    {
      body: { merge_commit_sha: sha, state: "open" },
      ...WRITTEN,
      ref: MERGE,
    },
    {
      body: { merge_commit_sha: "different", state: "open" },
      ...UNCHANGED,
      ref: MERGE,
    },
    { body: { head: { sha }, state: "open" }, ...WRITTEN, ref: HEAD },
    {
      body: { head: { sha: "different" }, state: "open" },
      ...UNCHANGED,
      ref: HEAD,
    },
    { body: { head: { sha }, state: "closed" }, ...UNCHANGED, ref: HEAD },
    { body: { state: "open" }, ...UNCHANGED, ref: HEAD },
    { body: undefined, ...UNCHANGED, ref: MERGE },
  ])(
    "checks $ref against $body before writing",
    async ({ body, methods, ref, warning }) => {
      expect.hasAssertions();

      const github = fakeGitHub();
      const call = vi.fn<CallGitHub>(pullResponse(github.call, body));
      const recorded = await commentThrough(DRIFT_REPORT, call, {
        ...PULL_REQUEST,
        GITHUB_REF: ref,
        GITHUB_SHA: sha,
      });

      expect(call).toHaveBeenCalledWith({
        method: "GET",
        token: "token-of-the-job",
        url: "https://api.github.com/repos/acme/shop/pulls/7",
      });
      expect(github.calls.map(({ method }) => method)).toStrictEqual(methods);
      expect(recorded.errors()).toBe(warning);
    },
  );
});

/** Who GitHub says wrote a comment, and whether it is taken for an earlier one. */
interface Author {
  readonly association: string;
  readonly login?: string;
  readonly methods: readonly string[];
  readonly type: string;
}

describe("commentOnPullRequest and who wrote the earlier comment", () => {
  // Anyone can write a comment that starts with the mark.
  it.each<Author>([
    { association: "NONE", methods: ["GET", "PATCH"], type: "Bot" },
    { association: "OWNER", methods: ["GET", "PATCH"], type: "User" },
    { association: "MEMBER", methods: ["GET", "PATCH"], type: "User" },
    { association: "COLLABORATOR", methods: ["GET", "PATCH"], type: "User" },
    {
      association: "CONTRIBUTOR",
      login: "stranger",
      methods: ["GET", "POST"],
      type: "User",
    },
    {
      association: "NONE",
      login: "stranger",
      methods: ["GET", "POST"],
      type: "User",
    },
  ])(
    "asks $methods when a $type with the role $association wrote it",
    async ({ association, login = "allowed", methods, type }) => {
      expect.hasAssertions();

      const github = githubThatLists(
        [
          {
            author_association: association,
            body: OLD,
            id: 2,
            user: { login, type },
          },
        ],
        {
          author_association: "OWNER",
          user: { login: "allowed", type: "User" },
        },
      );
      const recorded = await commentThrough(DRIFT_REPORT, github.call, {
        ...PULL_REQUEST,
        NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: "allowed",
      });

      expect(recorded.errors()).toBe("");
      expect(github.calls.map((call) => call.method)).toStrictEqual(methods);
    },
  );
});
