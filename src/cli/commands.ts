import type { ParsedLockfile, Route } from "../core/lockfile.js";
import { countDifferences, diffRoutes, keepOpenPaths } from "../core/diff.js";
import {
  driftReport,
  failureReport,
  matchReport,
  missingReport,
  unreadableReport,
} from "../report/report.js";
import { failed, succeeded } from "../build/attempt.js";
import { keptReport, writtenReport } from "../report/written.js";
import {
  openRoutesOf,
  parseLockfile,
  serializeLockfile,
} from "../core/lockfile.js";
import { readTextIfPresent, writeFileAtomically } from "../shared/files.js";
import type { Attempt } from "../build/attempt.js";
import type { Recording } from "../build/record-build.js";
import type { Report } from "../report/report.js";
import type { Target } from "./target.js";
import { hasSameLines } from "../core/lockfile-text.js";
import { messageOf } from "../shared/errors.js";

const ACCESS_DETAIL =
  "Check that it is a file that this command may read and write, then run this again.";

// A lockfile that is there and cannot be opened, such as a folder with that
// name, is something for its owner to put right. It gets a report that says
// so, not the report of an error nobody expected.
const readLocked = async (
  target: Target,
): Promise<Attempt<string | undefined>> => {
  try {
    return succeeded(await readTextIfPresent(target.file));
  } catch (error) {
    return failed(
      `Cannot read ${target.subject.lockfile}: ${messageOf(error)}.`,
      ACCESS_DETAIL,
    );
  }
};

// Writes the lockfile and reports it, or reports why it could not be written.
const write = async (
  target: Target,
  routes: readonly Route[],
  before: ParsedLockfile | undefined,
): Promise<Report> => {
  try {
    await writeFileAtomically(target.file, serializeLockfile(routes));
  } catch (error) {
    return failureReport(target.subject, {
      detail: ACCESS_DETAIL,
      headline: `Cannot write ${target.subject.lockfile}: ${messageOf(error)}.`,
    });
  }
  return writtenReport(target.subject, routes, before);
};

/**
 * Compares the routes of a build with the lockfile.
 * @param target - The lockfile to compare with.
 * @param recording - The routes of the build.
 * @returns What the comparison found.
 */
const check = async (target: Target, recording: Recording): Promise<Report> => {
  const read = await readLocked(target);
  if (!read.ok) {
    return failureReport(target.subject, read.failure);
  }
  if (read.value === undefined) {
    return missingReport(target.subject);
  }
  const locked = parseLockfile(read.value);
  if (!locked.ok) {
    return unreadableReport(target.subject, locked.problem);
  }
  const diff = diffRoutes(locked.routes, recording.routes);
  return countDifferences(diff) === 0
    ? matchReport(target.subject, recording.routes.length)
    : driftReport(target.subject, diff, read.value);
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
  const read = await readLocked(target);
  if (!read.ok) {
    return failureReport(target.subject, read.failure);
  }
  const before =
    read.value === undefined ? undefined : parseLockfile(read.value);
  if (before?.ok === false && before.problem.kind !== "content") {
    return unreadableReport(target.subject, before.problem);
  }
  // A person wrote `paths=*` on a line, so writing the file again keeps it,
  // also when other lines of the file cannot be read.
  const routes =
    read.value === undefined
      ? recording.routes
      : keepOpenPaths(openRoutesOf(read.value), recording.routes);
  // A file that already holds these lines is left alone. Git may have
  // checked it out with CRLF line endings, and writing it again would
  // change it on every run with nothing to commit.
  return read.value !== undefined &&
    hasSameLines(read.value, serializeLockfile(routes))
    ? keptReport(target.subject, routes)
    : write(target, routes, before);
};

export { check, update };
