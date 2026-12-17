import type { CallGitHub, GitHubAnswer, GitHubCall } from "./github-api.js";
import { isRecord } from "../shared/guards.js";
import { ok } from "node:assert/strict";

// Stand-ins for the part of the GitHub API that holds the comments of one
// pull request. What was asked of them can be looked at afterwards.

interface FakeGitHub {
  /** The text of every comment, oldest first. */
  readonly bodies: () => readonly string[];
  readonly call: CallGitHub;
  readonly calls: readonly GitHubCall[];
}

const OK = 200;
const CREATED = 201;
const PAGE_SIZE = 100;
const FIRST = 1;

// The address of one comment ends with its id.
const idIn = (url: string): number =>
  Number(url.slice(url.lastIndexOf("/") + FIRST));

// Who wrote a comment that a job wrote with its token.
const BY_A_JOB = {
  user: { login: "github-actions[bot]", type: "Bot" },
} as const;

// A GitHub with the comments of one pull request, each written by a job. The
// id of a comment is its position, starting at one.
const fakeGitHub = (written: readonly string[] = []): FakeGitHub => {
  const bodies = [...written];
  const calls: GitHubCall[] = [];
  const pageOf = (url: string): readonly unknown[] => {
    const end = Number(new URL(url).searchParams.get("page")) * PAGE_SIZE;
    const start = end - PAGE_SIZE;
    return bodies.slice(start, end).map((body, index) => ({
      body,
      id: start + index + FIRST,
      user: BY_A_JOB.user,
    }));
  };
  // Answers like GitHub: a page of comments, a new comment, a changed one.
  const answerOf = (call: GitHubCall): GitHubAnswer => {
    if (call.method === "GET") {
      return { body: pageOf(call.url), headers: {}, status: OK };
    }
    const text = String(call.json["body"]);
    if (call.method === "POST") {
      bodies.push(text);
      const added = { ...BY_A_JOB, body: text, id: bodies.length };
      return { body: added, headers: {}, status: CREATED };
    }
    const id = idIn(call.url);
    bodies[id - FIRST] = text;
    return { body: { ...BY_A_JOB, body: text, id }, headers: {}, status: OK };
  };
  return {
    bodies: (): readonly string[] => bodies,
    call: async (call): Promise<GitHubAnswer> => {
      calls.push(call);
      const answer = await Promise.resolve(answerOf(call));
      return answer;
    },
    calls,
  };
};

// A GitHub that gives the same answer to every request.
const githubThatAnswers = (answer: GitHubAnswer): CallGitHub => {
  const call: CallGitHub = async () => {
    const given = await Promise.resolve(answer);
    return given;
  };
  return call;
};

// A GitHub that lists the same comments on every page, and takes any comment.
const githubThatLists = (
  comments: unknown,
  author?: {
    readonly author_association: string;
    readonly user: { readonly login: string; readonly type: string };
  },
): FakeGitHub => {
  const real = fakeGitHub();
  return {
    ...real,
    call: async (call): Promise<GitHubAnswer> => {
      const answer = await real.call(call);
      if (call.method === "GET") {
        return { ...answer, body: comments };
      }
      ok(isRecord(answer.body));
      return { ...answer, body: { ...answer.body, ...author } };
    },
  };
};

export { BY_A_JOB, fakeGitHub, githubThatAnswers, githubThatLists };
