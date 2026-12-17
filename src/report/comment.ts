import { cannotComment, destinationOf, verifyRevision } from "./destination.js";
import { commentOf, markerOf } from "./comment-text.js";
import { isList, isRecord } from "../shared/guards.js";
import type { Destination } from "./destination.js";
import type { GitHubAnswer } from "./github-api.js";
import type { Place } from "./markdown.js";
import type { Report } from "./report.js";
import type { System } from "../cli/system.js";
import { messageOf } from "../shared/errors.js";
import { refusalOf } from "./refusal.js";
import { warningOf } from "./github.js";

const PAGE_SIZE = 100;
const FIRST_PAGE = 1;
// Stop after ten thousand comments. A partial search cannot rule out duplicates.
const LAST_PAGE = 100;
const NEXT_PAGE = /\brel\s*=\s*(?:"[^"]*\b)?next\b/iu;
const INCOMPLETE =
  "GitHub returned an incomplete comment page. A new comment could duplicate an earlier report. Check the job summary and rerun the job.";
const NOT_A_LIST =
  "GitHub answered the request for its comments with something that is not a list of comments, so the comment of an earlier run could not be looked for. Run the job again; if this stays, something between the job and GitHub answers in its place.";
const NOT_WRITTEN =
  "GitHub answered the comment with something that is not the comment it wrote, so it may not have been written. Run the job again; if this stays, something between the job and GitHub answers in its place.";
const TOO_MANY = `It has at least ${(PAGE_SIZE * LAST_PAGE).toLocaleString("en-US")} comments, too many to look through for the comment of an earlier run, and a new comment could repeat that one. The job summary has the report.`;

const OK = 200;
const CREATED = 201;
const NOT_SUCCESS = 300;
const FIRST_ID = 1;

const LINE_BREAK = "\n";

// Author associations eligible to own this integration.
const WRITERS: ReadonlySet<unknown> = new Set([
  "COLLABORATOR",
  "MEMBER",
  "OWNER",
]);

// An unexpected success status may come from a proxy in front of GitHub.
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

// An imprecise integer could point to a different comment.
const isCommentId = (id: unknown): id is number =>
  Number.isSafeInteger(id) && Number(id) >= FIRST_ID;

const FOREIGN =
  "Only another author has a comment for this lockfile. Set NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR to the login that owns the token before running the job again.";
const UNEXPECTED_WRITER =
  "The comment does not belong to the expected writer. Check that NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR is the login of the bot, owner, member or collaborator that owns the token before running the job again.";
type Candidate = number | typeof FOREIGN | undefined;

interface Comment {
  readonly body: string;
  readonly id: number;
  readonly login: string;
  readonly writer: boolean;
}

const present = (field: unknown): field is string =>
  typeof field === "string" && field.trim() !== "";

// Even a malformed entry after the marker could hide a second candidate.
// Never infer that no previous comment exists from an incomplete response.
const readComment = (comment: unknown, invalid: string): Comment => {
  if (!isRecord(comment)) {
    throw new Error(invalid);
  }
  const { author_association: association, body, id, user } = comment;
  if (
    !isCommentId(id) ||
    typeof body !== "string" ||
    !isRecord(user) ||
    !present(user["type"]) ||
    !present(user["login"])
  ) {
    throw new Error(invalid);
  }
  return {
    body,
    id,
    login: user["login"],
    writer: WRITERS.has(association) || user["type"] === "Bot",
  };
};

// Anyone can copy a marker. Match the login as well, and do not post a
// duplicate if the expected author no longer has the right permissions.
const candidateOf = (
  entry: unknown,
  marker: string,
  author: string,
): Candidate => {
  const comment = readComment(entry, NOT_A_LIST);
  if (!comment.body.startsWith(marker)) {
    return undefined;
  }
  if (comment.login !== author) {
    return comment.writer ? FOREIGN : undefined;
  }
  if (!comment.writer) {
    throw new Error(UNEXPECTED_WRITER);
  }
  return comment.id;
};

const choose = (previous: Candidate, next: Candidate): Candidate => {
  if (typeof previous !== "number") {
    return next ?? previous;
  }
  if (typeof next === "number") {
    throw new TypeError(
      "Found more than one comment from the same author for this lockfile. Resolve the duplicate comments before running the job again.",
    );
  }
  return previous;
};

// GitHub's own editor ends the lines of a comment with CR LF, and a page may
// drop the white space at its end, so neither tells two texts apart.
const asStored = (text: string): string =>
  text.replaceAll("\r\n", LINE_BREAK).trimEnd();

// Always construct our own URL. A Link header can come from a proxy.
const commentsOn = async (
  destination: Destination,
  page: number,
): Promise<readonly unknown[]> => {
  const { pull, repository, token } = destination;
  const answer = await destination.call({
    method: "GET",
    token,
    url: `${repository}/issues/${pull}/comments?per_page=${String(PAGE_SIZE)}&page=${String(page)}`,
  });
  const comments = bodyOf(answer, OK, NOT_A_LIST);
  if (!isList(comments)) {
    throw new Error(NOT_A_LIST);
  }
  if (
    comments.length < PAGE_SIZE &&
    NEXT_PAGE.test(String(answer.headers["link"]))
  ) {
    throw new Error(INCOMPLETE);
  }
  return comments;
};

interface Search {
  readonly marker: string;
  readonly page: number;
  readonly previous: Candidate;
}

const selected = (found: Candidate): number | undefined => {
  if (found === FOREIGN) {
    throw new Error(FOREIGN);
  }
  return found;
};

// Look through every page before choosing a comment to replace.
const findComment = async (
  destination: Destination,
  { marker, page, previous }: Search,
): Promise<number | undefined> => {
  const comments = await commentsOn(destination, page);
  let found = previous;
  for (const comment of comments) {
    found = choose(found, candidateOf(comment, marker, destination.author));
  }
  if (comments.length < PAGE_SIZE) {
    return selected(found);
  }
  if (page === LAST_PAGE) {
    throw new Error(TOO_MANY);
  }
  return findComment(destination, {
    marker,
    page: page + FIRST_PAGE,
    previous: found,
  });
};

// GitHub answers a write with the comment as it now stands: the one it was
// asked to write over, or a new one, holding the text it was sent. An answer
// with the text of before is not GitHub's, as from a cache on the way.
const confirmWritten = (
  answer: GitHubAnswer,
  existing: number | undefined,
  written: { readonly body: string; readonly author: string },
): void => {
  const expected = existing === undefined ? CREATED : OK;
  const comment = readComment(
    bodyOf(answer, expected, NOT_WRITTEN),
    NOT_WRITTEN,
  );
  if (
    asStored(comment.body) !== asStored(written.body) ||
    (existing !== undefined && comment.id !== existing)
  ) {
    throw new Error(NOT_WRITTEN);
  }
  if (comment.login !== written.author || !comment.writer) {
    throw new Error(UNEXPECTED_WRITER);
  }
};

const writeComment = async (
  report: Report,
  place: Place,
  destination: Destination,
): Promise<void> => {
  const { pull, repository, token } = destination;
  const marker = markerOf(place.key ?? place.file);
  const existing = await findComment(destination, {
    marker,
    page: FIRST_PAGE,
    previous: undefined,
  });
  if (existing === undefined && report.status === "ok") {
    // Nothing differs, and no earlier comment says otherwise.
    return;
  }
  const json = { body: commentOf(report, place) };
  await verifyRevision(destination);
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
  confirmWritten(answer, existing, {
    author: destination.author,
    body: json.body,
  });
};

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
 * Adds or updates this lockfile's report on a pull request.
 * A failure only warns, preserving the result of the check.
 * @param report - The report.
 * @param place - The paths safe to share in the comment.
 * @param system - Where the command line runs.
 */
const commentOnPullRequest = async (
  report: Report,
  place: Place,
  system: System,
): Promise<void> => {
  const destination = destinationOf(system);
  if ("line" in destination) {
    system.stderr.write(destination.line);
    return;
  }
  const problem = await attemptComment(report, place, destination);
  if (problem !== undefined) {
    system.stderr.write(warningOf(cannotComment(problem)));
  }
};

export { commentOnPullRequest };
