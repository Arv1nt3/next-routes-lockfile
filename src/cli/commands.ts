import { countDifferences, diffRoutes, keepOpenPaths } from "../core/diff.js";
import {
  driftReport,
  failureReport,
  matchReport,
  missingReport,
} from "../report/report.js";
import { keptReport, writtenReport } from "../report/written.js";
import { parseLockfile, serializeLockfile } from "../core/lockfile.js";
import { readLockfile, writeLockfile } from "./lockfile-access.js";
import type { Recording } from "../build/read-recording.js";
import type { Report } from "../report/report.js";
import type { Target } from "./target.js";
import { hasSameLines } from "../core/lockfile-text.js";
import { openRoutesOf } from "../core/lockfile-lines.js";
import { unreadableReport } from "../report/unreadable.js";

// Compares the routes of a build with the text of a lockfile.
const compare = (
  target: Target,
  text: string,
  recording: Recording,
): Report => {
  const locked = parseLockfile(text);
  if (!locked.ok) {
    return unreadableReport(target.subject, locked.problem);
  }
  const diff = diffRoutes(locked.routes, recording.routes);
  return countDifferences(diff) === 0
    ? matchReport(target.subject, recording.routes.length)
    : driftReport(target.subject, diff, text);
};

/**
 * Compares the routes of a build with the lockfile.
 * @param target - The lockfile to compare with.
 * @param recording - The routes of the build.
 * @returns What the comparison found.
 */
const check = async (target: Target, recording: Recording): Promise<Report> => {
  const read = await readLockfile(target);
  if (!read.ok) {
    return failureReport(target.subject, read.failure);
  }
  if (read.value === undefined) {
    return missingReport(target.subject);
  }
  // Bytes that are not UTF-8 give no text, only the problem.
  return typeof read.value === "string"
    ? compare(target, read.value, recording)
    : unreadableReport(target.subject, read.value);
};

// Writes the routes of a build over the text of a lockfile, if there is one.
const rewrite = async (
  target: Target,
  text: string | undefined,
  recording: Recording,
): Promise<Report> => {
  const before = text === undefined ? undefined : parseLockfile(text);
  if (before?.ok === false && before.problem.kind !== "content") {
    return unreadableReport(target.subject, before.problem);
  }
  // A person wrote `paths=*` on a line, so writing the file again keeps it,
  // also when other lines of the file cannot be read.
  const routes =
    text === undefined
      ? recording.routes
      : keepOpenPaths(openRoutesOf(text), recording.routes);
  const written = serializeLockfile(routes);
  // A file that already holds these lines is left alone. Git may have
  // checked it out with CRLF line endings, and writing it again would
  // change it on every run with nothing to commit.
  if (text !== undefined && hasSameLines(text, written)) {
    return keptReport(target.subject, routes);
  }
  const failure = await writeLockfile(target, written);
  return failure === undefined
    ? writtenReport(target.subject, routes, before)
    : failureReport(target.subject, failure);
};

/**
 * Writes the routes of a build to the lockfile.
 *
 * A lockfile that cannot be read, such as one with the markers of a merge
 * conflict, is written again: that is how such a file gets repaired. One
 * with a newer format, or one that is not UTF-8 text, is left alone, because
 * this version cannot tell what it would throw away.
 * @param target - The lockfile to write.
 * @param recording - The routes of the build.
 * @returns What was written, and how it differs from what was there.
 */
const update = async (
  target: Target,
  recording: Recording,
): Promise<Report> => {
  const read = await readLockfile(target);
  if (!read.ok) {
    return failureReport(target.subject, read.failure);
  }
  const text = read.value;
  // Bytes that are not UTF-8 give no text, only the problem.
  return typeof text === "object"
    ? unreadableReport(target.subject, text)
    : rewrite(target, text, recording);
};

export { check, update };
