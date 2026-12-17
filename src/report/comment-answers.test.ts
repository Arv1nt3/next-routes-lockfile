import type { CallGitHub, GitHubAnswer } from "./github-api.js";
import {
  PULL_REQUEST,
  WARNING,
  commentThrough,
} from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import {
  fakeGitHub,
  githubThatAnswers,
  githubThatLists,
} from "./comment.fixtures.js";
import { DRIFT_REPORT } from "./report.fixtures.js";
import { isRecord } from "../shared/guards.js";
import { markerOf } from "./comment-text.js";
import { ok } from "node:assert/strict";

vi.setConfig({ testTimeout: 1000 });

interface Answer {
  readonly body: unknown;
}

type Comment = Readonly<Record<string, unknown>>;

const OK = 200;
const CREATED = 201;
const MARKER = markerOf("next-routes.lock");
// The comment of an earlier run, the first on the pull request.
const OLD = `${MARKER}\nold`;
const ELSEWHERE =
  "Run the job again; if this stays, something between the job and GitHub answers in its place.";
const NOT_WRITTEN = `${WARNING} GitHub answered the comment with something that is not the comment it wrote, so it may not have been written. ${ELSEWHERE}\n`;
// 2 ** 53, one more than the largest whole number that a JavaScript number
// holds exactly.
const UNSAFE_ID = 9_007_199_254_740_992;
// The first status that says neither yes nor no.
const MULTIPLE_CHOICES = 300;
const NOT_A_LIST = `${WARNING} GitHub answered the request for its comments with something that is not a list of comments, so the comment of an earlier run could not be looked for. ${ELSEWHERE}\n`;

// A GitHub with these comments that changes its answer to every write.
const answeringWritesWith = (
  change: Partial<GitHubAnswer>,
  written: readonly string[] = [],
): CallGitHub => {
  const github = fakeGitHub(written);
  return async (call): Promise<GitHubAnswer> => {
    const answer = await github.call(call);
    return call.method === "GET" ? answer : { ...answer, ...change };
  };
};

// A GitHub with these comments that changes fields of the comment it answers
// every write with: the comment as it wrote it.
const answeringCommentWith = (
  change: (comment: Comment) => Comment,
  written: readonly string[] = [],
): CallGitHub => {
  const github = fakeGitHub(written);
  return async (call): Promise<GitHubAnswer> => {
    const answer = await github.call(call);
    if (call.method === "GET") {
      return answer;
    }
    ok(isRecord(answer.body));
    return { ...answer, body: { ...answer.body, ...change(answer.body) } };
  };
};

describe("commentOnPullRequest with a list that GitHub would not send", () => {
  it("warns, and adds no comment, when the comments are not a list", async () => {
    expect.hasAssertions();

    const github = githubThatLists({});
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toBe(NOT_A_LIST);
  });

  it("warns when the comments come with the status of a new comment", async () => {
    expect.hasAssertions();

    const github = fakeGitHub();
    const call: CallGitHub = async (request) => {
      const answer = await github.call(request);
      return { ...answer, status: CREATED };
    };
    const recorded = await commentThrough(DRIFT_REPORT, call);

    expect(recorded.errors()).toBe(NOT_A_LIST);
  });

  it("warns without posting when a marked comment has an impossible id", async () => {
    expect.hasAssertions();

    const github = githubThatLists([
      {
        body: OLD,
        id: -1,
        user: { login: "github-actions[bot]", type: "Bot" },
      },
    ]);
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toBe(NOT_A_LIST);
  });
});

describe("commentOnPullRequest with a status that says neither yes nor no", () => {
  it("says what GitHub answered", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      githubThatAnswers({
        body: undefined,
        headers: {},
        status: MULTIPLE_CHOICES,
      }),
    );

    expect(recorded.errors()).toContain(
      "Could not comment on the pull request. GitHub answered 300.",
    );
  });
});

describe("commentOnPullRequest with a write that GitHub would not answer so", () => {
  it.each<Answer>([{ body: undefined }, { body: {} }])(
    "warns when a new comment is answered with $body",
    async ({ body }) => {
      expect.hasAssertions();

      const recorded = await commentThrough(
        DRIFT_REPORT,
        answeringWritesWith({ body }),
      );

      expect(recorded.errors()).toBe(NOT_WRITTEN);
    },
  );

  it.each<Comment>([
    { id: "1" },
    { id: -1 },
    { id: 0 },
    { id: 1.5 },
    { id: UNSAFE_ID },
    { body: "another comment" },
    { body: MARKER },
    { user: undefined },
    { user: { type: "Bot" } },
    { user: { login: "github-actions[bot]" } },
  ])("warns when the new comment is answered with %o", async (fields) => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(() => fields),
    );

    expect(recorded.errors()).toBe(NOT_WRITTEN);
  });

  it("warns when a new comment is answered as a change", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringWritesWith({ status: OK }),
    );

    expect(recorded.errors()).toBe(NOT_WRITTEN);
  });

  it("warns when a change is answered as a new comment", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringWritesWith({ status: CREATED }, [OLD]),
    );

    expect(recorded.errors()).toBe(NOT_WRITTEN);
  });
});

describe("the account that actually wrote the comment", () => {
  it("warns when the token belongs to a different bot", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(() => ({
        user: { login: "another[bot]", type: "Bot" },
      })),
    );

    expect(recorded.errors()).toContain("NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR");
  });

  it("confirms a trusted writer with a configured login", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(() => ({
        author_association: "MEMBER",
        user: { login: "team", type: "User" },
      })),
      { ...PULL_REQUEST, NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: "team" },
    );

    expect(recorded.errors()).toBe("");
  });

  it("warns when the configured writer lacks the required association", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(() => ({
        author_association: "CONTRIBUTOR",
        user: { login: "team", type: "User" },
      })),
      { ...PULL_REQUEST, NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: "team" },
    );

    expect(recorded.errors()).toContain("NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR");
  });
});

describe("commentOnPullRequest with the comment written over", () => {
  it("warns when the answer is another comment than the one written over", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(() => ({ id: 2 }), [OLD]),
    );

    expect(recorded.errors()).toBe(NOT_WRITTEN);
  });

  // As a cache between the job and GitHub could answer.
  it("warns when the answer still holds the text of before", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(() => ({ body: OLD }), [OLD]),
    );

    expect(recorded.errors()).toBe(NOT_WRITTEN);
  });

  it("takes the text as GitHub's own editor would store it", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringCommentWith(
        (comment) => ({
          body: String(comment["body"]).replaceAll("\n", "\r\n").trimEnd(),
        }),
        [OLD],
      ),
    );

    expect(recorded.errors()).toBe("");
  });
});
