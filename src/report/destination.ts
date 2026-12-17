import { COMMENT_TOKEN_VARIABLE, settingOf } from "../shared/environment.js";
import type { CallGitHub } from "./github-api.js";
import type { Environment } from "../shared/environment.js";
import type { System } from "../cli/system.js";
import { codeSpan } from "./quoting.js";
import { isRecord } from "../shared/guards.js";
import { refusalOf } from "./refusal.js";
import { repositoryAddressOf } from "./repository-address.js";
import { warningOf } from "./github.js";

/** The pull request a comment goes to, and what may write there. */
interface Destination {
  readonly author: string;
  readonly call: CallGitHub;
  readonly head: boolean;
  readonly sha: string | undefined;
  /** The number of the pull request. */
  readonly pull: string;
  /** The address of the repository in the GitHub API. */
  readonly repository: string;
  readonly token: string;
}

/** Why a comment has nowhere to go, as the line to print about it. */
interface Nowhere {
  readonly line: string;
}

// GitHub checks out `refs/pull/<number>/merge` for a job of a pull request.
const PULL_REQUEST_REF = /^refs\/pull\/(?<pull>[1-9]\d*)\/(?:merge|head)$/u;
// Where a match of that pattern has the number of the pull request.
const PULL = 1;

// A token is made of visible ASCII characters. Anything else, such as a line
// break left over from a file, cannot be sent in a header, and the error
// about that header would quote the token in the log.
const TOKEN_SHAPE = /^[!-~]+$/u;
const BAD_TOKEN =
  "The token has a character that no token has, such as a space or a line break. Check how the step sets it.";

// The action passes its `token` input on, and that input has the token of the
// job unless the workflow sets it. An empty one names a secret that does not
// exist. A step that runs the command itself sets the variable in its `env`.
const NO_TOKEN = `No token is set. With the action of next-routes-lockfile, its \`token\` input is empty: name a secret that exists, or leave the input out to use the token of the job. When the step runs the command itself, give it \`${COMMENT_TOKEN_VARIABLE}: \${{ github.token }}\` in its \`env\`.`;

// The number of the pull request is read from the ref only. A workflow that
// runs on `pull_request_target` has it in its event too, but such a job holds
// a token that can write while it builds the code of a fork, and this command
// must not invite anyone to build that way.
const ON_PULL_REQUEST =
  "A comment is written in a job of a workflow that runs on `pull_request`.";

const notForPullRequest = (ref: string): string =>
  ref === ""
    ? `No comment was written: \`GITHUB_REF\` is not set, so the pull request cannot be identified. ${ON_PULL_REQUEST}`
    : `No comment was written: unsupported pull request ref ${codeSpan(ref)}. ${ON_PULL_REQUEST}`;

// A job that runs for a branch or a tag does nothing wrong, and one workflow
// often runs for pushes and for pull requests alike. A plain line says why
// there is no comment: a warning would mark every such run.
const outsidePullRequest = (ref: string): Nowhere => ({
  line: `${notForPullRequest(ref)}\n`,
});

/**
 * Says that a comment could not be written, and why.
 * @param problem - Why, and what to do about it.
 * @returns The text of the warning.
 */
const cannotComment = (problem: string): string =>
  `Could not comment on the pull request. ${problem}`;

// Something in the job is wrong, which is worth a warning.
const blocked = (problem: string): Nowhere => ({
  line: warningOf(cannotComment(problem)),
});

// The variable of this tool comes first: the build is started without it.
// `GITHUB_TOKEN` is for a workflow that sets it already, and the build of the
// app gets that one too. An empty variable counts as one that is not set: a
// workflow gives an empty value for a secret that does not exist, and that
// must not hide the token of the job.
const tokenOf = (environment: Environment): string =>
  settingOf(environment, COMMENT_TOKEN_VARIABLE) ??
  settingOf(environment, "GITHUB_TOKEN") ??
  "";

const tokenProblemOf = (token: string): string | undefined => {
  if (token === "") {
    return NO_TOKEN;
  }
  return TOKEN_SHAPE.test(token) ? undefined : BAD_TOKEN;
};

// Adds the token, once it is one that can be sent.
const withToken = (
  found: Omit<Destination, "token">,
  environment: Environment,
): Destination | Nowhere => {
  const token = tokenOf(environment);
  const problem = tokenProblemOf(token);
  return problem === undefined ? { ...found, token } : blocked(problem);
};

/**
 * Finds the pull request that a job runs for, from the variables of the job.
 * Whatever keeps a comment from being written is found here, before any
 * request is sent.
 * @param system - Where the command line runs.
 * @returns Where the comment goes, or the line that says why it goes
 *   nowhere.
 */
const destinationOf = (system: System): Destination | Nowhere => {
  if (system.environment["GITHUB_EVENT_NAME"] === "pull_request_target") {
    return {
      line: `No comment was written for \`pull_request_target\`. ${ON_PULL_REQUEST}\n`,
    };
  }
  const ref = settingOf(system.environment, "GITHUB_REF") ?? "";
  const pull = PULL_REQUEST_REF.exec(ref)?.[PULL];
  if (pull === undefined) {
    return outsidePullRequest(ref);
  }
  const repository = repositoryAddressOf(system.environment);
  if (typeof repository !== "string") {
    return blocked(repository.problem);
  }
  return withToken(
    {
      author:
        settingOf(system.environment, "NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR") ??
        "github-actions[bot]",
      call: system.github,
      head: ref.endsWith("/head"),
      pull,
      repository,
      sha: settingOf(system.environment, "GITHUB_SHA"),
    },
    system.environment,
  );
};

const OK = 200;

const revisionOf = (body: unknown, head: boolean): unknown => {
  if (!isRecord(body) || body["state"] !== "open") {
    return undefined;
  }
  if (!head) {
    return body["merge_commit_sha"];
  }
  const source = body["head"];
  return isRecord(source) ? source["sha"] : undefined;
};

/**
 * An old job can be run again after a push. Verify the current SHA just
 * before writing. A workflow still serializes its jobs, since a push or
 * another writer may race the final request.
 * @param destination - The job and the pull request to verify.
 */
const verifyRevision = async (destination: Destination): Promise<void> => {
  const { sha, pull, repository, token, head } = destination;
  if (sha === undefined) {
    return;
  }
  const answer = await destination.call({
    method: "GET",
    token,
    url: `${repository}/pulls/${pull}`,
  });
  if (answer.status !== OK) {
    throw new Error(refusalOf(answer));
  }
  if (revisionOf(answer.body, head) !== sha) {
    throw new Error(
      "The job does not match the current revision of an open pull request. Run the check on the latest commit.",
    );
  }
};

export { cannotComment, destinationOf, verifyRevision };
export type { Destination };
