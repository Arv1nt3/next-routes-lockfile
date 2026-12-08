import type { CallGitHub, GitHubAnswer } from "./github-api.js";
import { escapeMessage, repositoryPathOf, summarize } from "./github.js";
import { isList, isRecord } from "../shared/guards.js";
import { COMMENT_TOKEN_VARIABLE } from "../shared/environment.js";
import type { Environment } from "../shared/environment.js";
import type { Report } from "./report.js";
import type { System } from "../cli/system.js";
import { messageOf } from "../shared/errors.js";

/** The pull request a comment goes to, and what may write there. */
interface Destination {
  readonly call: CallGitHub;
  /** The number of the pull request. */
  readonly pull: string;
  /** The address of the repository in the GitHub API. */
  readonly repository: string;
  readonly token: string;
}

const DEFAULT_API = "https://api.github.com";
// GitHub checks out `refs/pull/<number>/merge` for a job of a pull request.
const PULL_REQUEST_REF = /^refs\/pull\/(?<pull>\d+)\//u;
// Where a match of that pattern has the number of the pull request.
const PULL = 1;

const PAGE_SIZE = 100;
const FIRST_PAGE = 1;
// A thousand comments. A pull request with more gets one more comment.
const LAST_PAGE = 10;

const OK = 200;
const CREATED = 201;
const FORBIDDEN = 403;
const NOT_FOUND = 404;

const NO_TOKEN = `No token is set. Give the step the token of the job as \`${COMMENT_TOKEN_VARIABLE}\` in its \`env\`.`;
const PERMISSION_HINT =
  "The job needs the permission `pull-requests: write`, and a pull request from a fork does not get it.";

/**
 * Makes the mark that a comment about a lockfile starts with. It is hidden
 * in the comment, so that the next run finds the comment and writes over it
 * instead of adding another. Each lockfile of a repository has its own.
 * @param file - Path of the lockfile inside the repository.
 * @returns The mark.
 */
const markerOf = (file: string): string =>
  `<!-- next-routes-lockfile ${encodeURI(file)} -->`;

// The variable of this tool comes first: the build is started without it.
// `GITHUB_TOKEN` is for a workflow that sets it already, and the build of the
// app gets that one too.
const tokenOf = (environment: Environment): string =>
  environment[COMMENT_TOKEN_VARIABLE] ?? environment["GITHUB_TOKEN"] ?? "";

const refusalOf = (status: number): string => {
  const answer = `GitHub answered ${String(status)}.`;
  return status === FORBIDDEN || status === NOT_FOUND
    ? `${answer} ${PERMISSION_HINT}`
    : answer;
};

// An answer that says no is thrown, so that every way a comment can fail
// ends in one place.
const bodyOf = (answer: GitHubAnswer): unknown => {
  if (answer.status !== OK && answer.status !== CREATED) {
    throw new Error(refusalOf(answer.status));
  }
  return answer.body;
};

// Gives the id of a comment that starts with the marker.
const markedIdOf = (comment: unknown, marker: string): number | undefined => {
  if (!isRecord(comment)) {
    return undefined;
  }
  const { body, id } = comment;
  return typeof body === "string" &&
    body.startsWith(marker) &&
    typeof id === "number"
    ? id
    : undefined;
};

// Looks for the comment of an earlier run, one page of comments at a time.
const findComment = async (
  destination: Destination,
  marker: string,
  page: number,
): Promise<number | undefined> => {
  const { pull, repository, token } = destination;
  const answer = await destination.call({
    method: "GET",
    token,
    url: `${repository}/issues/${pull}/comments?per_page=${String(PAGE_SIZE)}&page=${String(page)}`,
  });
  const comments = bodyOf(answer);
  if (!isList(comments)) {
    // Not a list of comments, so none of them is the one to write over.
    return undefined;
  }
  const found = comments
    .map((comment) => markedIdOf(comment, marker))
    .find((id) => id !== undefined);
  if (
    found !== undefined ||
    comments.length < PAGE_SIZE ||
    page === LAST_PAGE
  ) {
    return found;
  }
  const later = await findComment(destination, marker, page + FIRST_PAGE);
  return later;
};

const writeComment = async (
  report: Report,
  marker: string,
  destination: Destination,
): Promise<void> => {
  const { pull, repository, token } = destination;
  const existing = await findComment(destination, marker, FIRST_PAGE);
  if (existing === undefined && report.status === "ok") {
    // Nothing differs, and no earlier comment says otherwise.
    return;
  }
  const json = { body: `${marker}\n${summarize(report)}` };
  const answer = await destination.call(
    existing === undefined
      ? {
          json,
          method: "POST",
          token,
          url: `${repository}/issues/${pull}/comments`,
        }
      : {
          json,
          method: "PATCH",
          token,
          url: `${repository}/issues/comments/${String(existing)}`,
        },
  );
  bodyOf(answer);
};

// Gives what kept the comment from being written, if anything did.
const attemptComment = async (
  report: Report,
  marker: string,
  destination: Destination,
): Promise<string | undefined> => {
  if (destination.token === "") {
    return NO_TOKEN;
  }
  try {
    await writeComment(report, marker, destination);
    return undefined;
  } catch (error) {
    return messageOf(error);
  }
};

/**
 * Writes a report as a comment on the pull request that a GitHub Actions job
 * runs for. The comment of an earlier run is written over, so a pull request
 * has one comment per lockfile, and it says how things stand now.
 *
 * A comment that cannot be written is a warning. It never fails the run: the
 * result of the check does not depend on a comment.
 * @param report - The report.
 * @param lockfile - Absolute path of the lockfile.
 * @param system - Where the command line runs.
 */
const commentOnPullRequest = async (
  report: Report,
  lockfile: string,
  system: System,
): Promise<void> => {
  const { environment } = system;
  const pull = environment["GITHUB_REF"]?.match(PULL_REQUEST_REF)?.[PULL];
  const repository = environment["GITHUB_REPOSITORY"];
  if (pull === undefined || repository === undefined) {
    // The job does not run for a pull request, so there is nowhere to comment.
    return;
  }
  const api = environment["GITHUB_API_URL"] ?? DEFAULT_API;
  const problem = await attemptComment(
    report,
    markerOf(repositoryPathOf(lockfile, system)),
    {
      call: system.github,
      pull,
      repository: `${api}/repos/${repository}`,
      token: tokenOf(environment),
    },
  );
  if (problem !== undefined) {
    const warning = `Could not comment on the pull request. ${problem}`;
    system.stderr.write(
      `::warning title=next-routes-lockfile::${escapeMessage(warning)}\n`,
    );
  }
};

export { commentOnPullRequest, markerOf };
