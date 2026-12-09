import type { ParsedLockfile, Route } from "../core/lockfile.js";
import type { Report, Subject } from "./report.js";
import { countDifferences, diffRoutes } from "../core/diff.js";
import { countOf, lockfileIn, reportOf } from "./report.js";
import type { RouteDiff } from "../core/diff.js";

// The headline for a lockfile that had nothing to compare with: there was
// none, or the one that was there could not be read.
const freshHeadline = (
  lockfile: string,
  routes: string,
  unreadableLine: number | undefined,
): string =>
  unreadableLine === undefined
    ? `Wrote ${lockfile} (${routes}). Commit it.`
    : `Wrote ${lockfile} again (${routes}), because its line ${String(unreadableLine)} could not be read. Commit it.`;

const comparedReport = (
  subject: Subject,
  routes: string,
  diff: RouteDiff,
): Report => {
  const changes = countDifferences(diff);
  // With no change, the file was written only because its lines differed
  // from what `update` writes, as with routes in another order.
  const headline =
    changes === 0
      ? `Wrote ${lockfileIn(subject)} again in the form that update writes (${routes}), with no route changed. Commit it.`
      : `Updated ${lockfileIn(subject)} with ${countOf(changes, "change")}. Commit it.`;
  return { ...reportOf(subject, "ok", headline), diff };
};

/**
 * Reports a lockfile that was left as it was, because it already held the
 * lines that `update` would write.
 * @param subject - What the run is about.
 * @param routes - The routes of the build.
 * @returns The report.
 */
const keptReport = (subject: Subject, routes: readonly Route[]): Report =>
  reportOf(
    subject,
    "ok",
    `${lockfileIn(subject)} is already up to date (${countOf(routes.length, "route")}).`,
  );

/**
 * Reports a lockfile that was written.
 * @param subject - What the run is about.
 * @param routes - The routes that were written.
 * @param before - What the lockfile held before; undefined when there was
 *   none.
 * @returns The report. It lists what changed when the lockfile could be read
 *   before, and says so when it could not.
 */
const writtenReport = (
  subject: Subject,
  routes: readonly Route[],
  before?: ParsedLockfile,
): Report => {
  const count = countOf(routes.length, "route");
  if (before?.ok === true) {
    return comparedReport(subject, count, diffRoutes(before.routes, routes));
  }
  return reportOf(
    subject,
    "ok",
    freshHeadline(lockfileIn(subject), count, before?.problem.line),
  );
};

export { keptReport, writtenReport };
