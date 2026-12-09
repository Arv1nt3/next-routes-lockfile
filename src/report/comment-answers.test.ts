import type { CallGitHub, GitHubAnswer } from "./github-api.js";
import { WARNING, commentThrough } from "./pull-request.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { fakeGitHub, githubThatLists } from "./comment.fixtures.js";
import { DRIFT_REPORT } from "./report.fixtures.js";
import { markerOf } from "./comment.js";

vi.setConfig({ testTimeout: 1000 });

interface Answer {
  readonly body: unknown;
}

// The comment of an earlier run, the first on the pull request.
const OLD = `${markerOf("next-routes.lock")}\nold`;
const ELSEWHERE =
  "Run the job again; if this stays, something between the job and GitHub answers in its place.";
const NOT_WRITTEN = `${WARNING} GitHub answered the comment with something that is not the comment it wrote, so it may not have been written. ${ELSEWHERE}\n`;

// A GitHub with these comments that answers every write with the same body.
const answeringWritesWith = (
  body: unknown,
  written: readonly string[] = [],
): CallGitHub => {
  const github = fakeGitHub(written);
  return async (call): Promise<GitHubAnswer> => {
    const answer = await github.call(call);
    return call.method === "GET" ? answer : { ...answer, body };
  };
};

describe("commentOnPullRequest with an answer that GitHub would not send", () => {
  it("warns, and adds no comment, when the comments are not a list", async () => {
    expect.hasAssertions();

    const github = githubThatLists({});
    const recorded = await commentThrough(DRIFT_REPORT, github.call);

    expect(github.calls.map((call) => call.method)).toStrictEqual(["GET"]);
    expect(recorded.errors()).toBe(
      `${WARNING} GitHub answered the request for its comments with something that is not a list of comments, so the comment of an earlier run could not be looked for. ${ELSEWHERE}\n`,
    );
  });

  it.each<Answer>([{ body: undefined }, { body: {} }, { body: { id: "1" } }])(
    "warns when a new comment is answered with $body",
    async ({ body }) => {
      expect.hasAssertions();

      const recorded = await commentThrough(
        DRIFT_REPORT,
        answeringWritesWith(body),
      );

      expect(recorded.errors()).toBe(NOT_WRITTEN);
    },
  );

  it("warns when the answer is another comment than the one written over", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringWritesWith({ id: 2 }, [OLD]),
    );

    expect(recorded.errors()).toBe(NOT_WRITTEN);
  });

  it("takes the comment it wrote over for the answer", async () => {
    expect.hasAssertions();

    const recorded = await commentThrough(
      DRIFT_REPORT,
      answeringWritesWith({ id: 1 }, [OLD]),
    );

    expect(recorded.errors()).toBe("");
  });
});
