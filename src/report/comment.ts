import { COMMENT_TOKEN_VARIABLE, settingOf } from "../shared/environment.js";
import type { CallGitHub, GitHubAnswer } from "./github-api.js";
import { isList, isRecord } from "../shared/guards.js";
import { repositoryPathOf, warningOf } from "./github.js";
import { Buffer } from "node:buffer";

import type { Environment } from "../shared/environment.js";
import type { Report } from "./report.js";
import type { System } from "../cli/system.js";
import { reasonOf } from "../shared/errors.js";
import { summarize } from "./markdown.js";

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
// A thousand comments. On a pull request with more, the comment of an
// earlier run may not be found, and the run adds a new one.
const LAST_PAGE = 10;

const OK = 200;
const CREATED = 201;
const FORBIDDEN = 403;
const NOT_FOUND = 404;

// GitHub takes no comment longer than this.
const COMMENT_ROOM = 65_536;
const LINE_BREAK = "\n";

// A token is made of visible ASCII characters. Anything else, such as a line
// break left over from a file, cannot be sent in a header, and the error
// about that header would quote the token in the log.
const TOKEN_SHAPE = /^[!-~]+$/u;
const BAD_TOKEN =
  "The token has a character that no token has, such as a space or a line break. Check how the step sets it.";

// Who GitHub says wrote a comment, for the ones who may write to the
// repository.
const WRITERS: ReadonlySet<unknown> = new Set([
  "COLLABORATOR",
  "MEMBER",
  "OWNER",
]);

// The action passes its `token` input on, and that input has the token of the
// job unless the workflow sets it. An empty one names a secret that does not
// exist. A step that runs the command itself sets the variable in its `env`.
const NO_TOKEN = `No token is set. With the action of next-routes-lockfile, its \`token\` input is empty: name a secret that exists, or leave the input out to use the token of the job. When the step runs the command itself, give it \`${COMMENT_TOKEN_VARIABLE}: \${{ github.token }}\` in its \`env\`.`;
const PERMISSION_HINT =
  "The job needs the permission `pull-requests: write`, and a pull request from a fork does not get it.";

// The number of the pull request is read from the ref only. A workflow that
// runs on `pull_request_target` has it in its event too, but such a job holds
// a token that can write while it builds the code of a fork, and this command
// must not invite anyone to build that way.
const ON_PULL_REQUEST =
  "A comment is written in a job of a workflow that runs on `pull_request`.";

const notForPullRequest = (ref: string | undefined): string =>
  ref === undefined
    ? `No comment was written: \`GITHUB_REF\` is not set, so this is not a job of a pull request. ${ON_PULL_REQUEST}`
    : `No comment was written: the job runs for \`${ref}\`, not for a pull request. ${ON_PULL_REQUEST}`;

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
// app gets that one too. An empty variable counts as one that is not set: a
// workflow gives an empty value for a secret that does not exist, and that
// must not hide the token of the job.
const tokenOf = (environment: Environment): string =>
  settingOf(environment, COMMENT_TOKEN_VARIABLE) ??
  settingOf(environment, "GITHUB_TOKEN") ??
  "";

// GitHub says why it refused in the `message` of its answer.
const refusalOf = ({ body, status }: GitHubAnswer): string => {
  const said =
    isRecord(body) && typeof body["message"] === "string"
      ? ` (${body["message"]})`
      : "";
  const answer = `GitHub answered ${String(status)}${said}.`;
  return status === FORBIDDEN || status === NOT_FOUND
    ? `${answer} ${PERMISSION_HINT}`
    : answer;
};

// An answer that says no is thrown, so that every way a comment can fail
// ends in one place.
const bodyOf = (answer: GitHubAnswer): unknown => {
  if (answer.status !== OK && answer.status !== CREATED) {
    throw new Error(refusalOf(answer));
  }
  return answer.body;
};

// Anyone who can comment can start a comment with the mark. Only a comment
// of a bot, as the token of a job is, or of someone who may write to the
// repository is taken for the comment of an earlier run. Otherwise a
// stranger could have this command write over a comment of theirs, or keep
// it from ever writing its own.
const isByWriter = (comment: Readonly<Record<string, unknown>>): boolean => {
  const { author_association: association, user } = comment;
  return WRITERS.has(association) || (isRecord(user) && user["type"] === "Bot");
};

// Gives the id of a comment of an earlier run: one that starts with the mark.
const markedIdOf = (comment: unknown, marker: string): number | undefined => {
  if (!isRecord(comment)) {
    return undefined;
  }
  const { body, id } = comment;
  return typeof body === "string" &&
    body.startsWith(marker) &&
    typeof id === "number" &&
    isByWriter(comment)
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

// The comment: the mark, then as much of the report as GitHub takes.
const commentOf = (report: Report, file: string): string => {
  const start = `${markerOf(file)}${LINE_BREAK}`;
  const room = COMMENT_ROOM - Buffer.byteLength(start);
  return `${start}${summarize(report, file, room)}`;
};

const writeComment = async (
  report: Report,
  file: string,
  destination: Destination,
): Promise<void> => {
  const { pull, repository, token } = destination;
  const existing = await findComment(destination, markerOf(file), FIRST_PAGE);
  if (existing === undefined && report.status === "ok") {
    // Nothing differs, and no earlier comment says otherwise.
    return;
  }
  const json = { body: commentOf(report, file) };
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
  file: string,
  destination: Destination,
): Promise<string | undefined> => {
  if (destination.token === "") {
    return NO_TOKEN;
  }
  if (!TOKEN_SHAPE.test(destination.token)) {
    return BAD_TOKEN;
  }
  try {
    await writeComment(report, file, destination);
    return undefined;
  } catch (error) {
    return reasonOf(error);
  }
};

// Gives the pull request to comment on, or why there is none.
const destinationOf = (system: System): Destination | string | undefined => {
  const { environment } = system;
  const ref = settingOf(environment, "GITHUB_REF");
  const pull = ref?.match(PULL_REQUEST_REF)?.[PULL];
  if (pull === undefined) {
    return notForPullRequest(ref);
  }
  const repository = environment["GITHUB_REPOSITORY"];
  if (repository === undefined) {
    return undefined;
  }
  const api = environment["GITHUB_API_URL"] ?? DEFAULT_API;
  return {
    call: system.github,
    pull,
    repository: `${api}/repos/${repository}`,
    token: tokenOf(environment),
  };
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
  const destination = destinationOf(system);
  if (typeof destination === "string") {
    system.stderr.write(warningOf(destination));
    return;
  }
  if (destination === undefined) {
    return;
  }
  const problem = await attemptComment(
    report,
    repositoryPathOf(lockfile, system),
    destination,
  );
  if (problem !== undefined) {
    system.stderr.write(
      warningOf(`Could not comment on the pull request. ${problem}`),
    );
  }
};

export { commentOnPullRequest, markerOf };
