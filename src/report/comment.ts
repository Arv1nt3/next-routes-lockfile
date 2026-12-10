import { cannotComment, destinationOf } from "./destination.js";
import { commentOf, markerOf } from "./comment-text.js";
import { isList, isRecord } from "../shared/guards.js";
import { repositoryPlaceOf, warningOf } from "./github.js";
import type { Destination } from "./destination.js";
import type { GitHubAnswer } from "./github-api.js";
import type { Place } from "./markdown.js";
import type { Report } from "./report.js";
import type { System } from "../cli/system.js";
import { messageOf } from "../shared/errors.js";
import { refusalOf } from "./refusal.js";

const PAGE_SIZE = 100;
const FIRST_PAGE = 1;
// Ten thousand comments. A pull request with more is not worth that many
// requests, and a run that has not seen every comment cannot tell whether a
// new one would be a second.
const LAST_PAGE = 100;
// An answer that is not what GitHub sends, such as a page from a proxy, says
// nothing about the comments. Taking it for none could add a second comment,
// and taking it for a write could hide one that failed.
const NOT_A_LIST =
  "GitHub answered the request for its comments with something that is not a list of comments, so the comment of an earlier run could not be looked for. Run the job again; if this stays, something between the job and GitHub answers in its place.";
const NOT_WRITTEN =
  "GitHub answered the comment with something that is not the comment it wrote, so it may not have been written. Run the job again; if this stays, something between the job and GitHub answers in its place.";
const TOO_MANY = `It has at least ${(PAGE_SIZE * LAST_PAGE).toLocaleString("en-US")} comments, too many to look through for the comment of an earlier run, and a new comment could repeat that one. The job summary has the report.`;

// GitHub answers a read and a change with 200, and a new comment with 201.
const OK = 200;
const CREATED = 201;
// The first status that does not say yes.
const NOT_SUCCESS = 300;
// GitHub numbers comments from 1 up.
const FIRST_ID = 1;

const LINE_BREAK = "\n";

// Who GitHub says wrote a comment, for the ones who may write to the
// repository.
const WRITERS: ReadonlySet<unknown> = new Set([
  "COLLABORATOR",
  "MEMBER",
  "OWNER",
]);

// Gives what GitHub sent with the status it answers the request with. An
// answer that says no is thrown, so that every way a comment can fail ends in
// one place. One that says yes with another status is not from GitHub, and
// `unexpected` says so.
const bodyOf = (
  answer: GitHubAnswer,
  expected: number,
  unexpected: string,
): unknown => {
  if (answer.status === expected) {
    return answer.body;
  }
  throw new Error(answer.status < NOT_SUCCESS ? unexpected : refusalOf(answer));
};

// The id of a comment as GitHub gives it: a whole number from 1 up, which a
// JavaScript number holds exactly. Any other would name another comment.
const isCommentId = (id: unknown): id is number =>
  Number.isSafeInteger(id) && Number(id) >= FIRST_ID;

// Anyone who can comment can start a comment with the mark. Only a comment
// of a bot, as the token of a job is, or of someone who may write to the
// repository is taken for the comment of an earlier run. Otherwise a
// stranger could have this command write over a comment of theirs, or keep
// it from ever writing its own.
const isByWriter = (comment: Readonly<Record<string, unknown>>): boolean => {
  const { author_association: association, user } = comment;
  return WRITERS.has(association) || (isRecord(user) && user["type"] === "Bot");
};

// Gives the id of a comment whose text passes a test.
const idWhere = (
  comment: unknown,
  holds: (body: string) => boolean,
): number | undefined => {
  if (!isRecord(comment)) {
    return undefined;
  }
  const { body, id } = comment;
  return typeof body === "string" && holds(body) && isCommentId(id)
    ? id
    : undefined;
};

// Gives the id of the comment of an earlier run: one that starts with the
// mark, by someone who may write to the repository.
const earlierIdOf = (comment: unknown, marker: string): number | undefined =>
  isRecord(comment) && isByWriter(comment)
    ? idWhere(comment, (body) => body.startsWith(marker))
    : undefined;

// GitHub's own editor ends the lines of a comment with CR LF, and a page may
// drop the white space at its end, so neither tells two texts apart.
const asStored = (text: string): string =>
  text.replaceAll("\r\n", LINE_BREAK).trimEnd();

// Gives one page of the comments on the pull request, as GitHub sent it.
const commentsOn = async (
  destination: Destination,
  page: number,
): Promise<unknown> => {
  const { pull, repository, token } = destination;
  const answer = await destination.call({
    method: "GET",
    token,
    url: `${repository}/issues/${pull}/comments?per_page=${String(PAGE_SIZE)}&page=${String(page)}`,
  });
  return bodyOf(answer, OK, NOT_A_LIST);
};

// Looks for the comment of an earlier run, one page of comments at a time.
const findComment = async (
  destination: Destination,
  marker: string,
  page: number,
): Promise<number | undefined> => {
  const comments = await commentsOn(destination, page);
  if (!isList(comments)) {
    throw new Error(NOT_A_LIST);
  }
  const found = comments
    .map((comment) => earlierIdOf(comment, marker))
    .find((id) => id !== undefined);
  if (found !== undefined || comments.length < PAGE_SIZE) {
    return found;
  }
  if (page === LAST_PAGE) {
    throw new Error(TOO_MANY);
  }
  const later = await findComment(destination, marker, page + FIRST_PAGE);
  return later;
};

// GitHub answers a write with the comment as it now stands: the one it was
// asked to write over, or a new one, holding the text it was sent. An answer
// with the text of before is not GitHub's, as from a cache on the way.
const confirmWritten = (
  answer: GitHubAnswer,
  existing: number | undefined,
  written: string,
): void => {
  const expected = existing === undefined ? CREATED : OK;
  const comment = bodyOf(answer, expected, NOT_WRITTEN);
  const id = idWhere(comment, (body) => asStored(body) === asStored(written));
  if (id === undefined || (existing !== undefined && id !== existing)) {
    throw new Error(NOT_WRITTEN);
  }
};

const writeComment = async (
  report: Report,
  place: Place,
  destination: Destination,
): Promise<void> => {
  const { pull, repository, token } = destination;
  const marker = markerOf(place.file);
  const existing = await findComment(destination, marker, FIRST_PAGE);
  if (existing === undefined && report.status === "ok") {
    // Nothing differs, and no earlier comment says otherwise.
    return;
  }
  const json = { body: commentOf(report, place) };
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
  confirmWritten(answer, existing, json.body);
};

// Gives what kept the comment from being written, if anything did.
const attemptComment = async (
  report: Report,
  place: Place,
  destination: Destination,
): Promise<string | undefined> => {
  try {
    await writeComment(report, place, destination);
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
 * A comment that cannot be written is a warning, and a job that runs for no
 * pull request gets a plain line. Neither fails the run: the result of the
 * check does not depend on a comment.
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
  if ("line" in destination) {
    system.stderr.write(destination.line);
    return;
  }
  const problem = await attemptComment(
    report,
    await repositoryPlaceOf(lockfile, system),
    destination,
  );
  if (problem !== undefined) {
    system.stderr.write(warningOf(cannotComment(problem)));
  }
};

export { commentOnPullRequest };
