import type { LockfileProblem, Route } from "../core/lockfile.js";
import type { RouteChange, RouteDiff } from "../core/diff.js";
import type { Command } from "../cli/args.js";
import { countDifferences } from "../core/diff.js";
import { describeRendering } from "../core/lockfile.js";

/**
 * How a run ended: the routes match the lockfile, they differ from it, there
 * is no lockfile yet, or the run could not tell.
 */
type Status = "drift" | "error" | "missing" | "ok";

/** A problem that belongs to one place in the lockfile. */
interface Finding {
  /** One-based line of the lockfile; undefined for a route it does not list. */
  readonly line: number | undefined;
  readonly message: string;
  readonly title: string;
}

/** The result of one run, in the shape every output format is made from. */
interface Report {
  /** The command that makes the lockfile match the build, when that helps. */
  readonly accept: string | undefined;
  /**
   * What a coding agent has to know before it runs that command, when the
   * command would hide a change instead of deciding about it.
   */
  readonly agentNote: string | undefined;
  readonly command: Command;
  /** What to know or do beyond the headline. */
  readonly detail: string | undefined;
  readonly diff: RouteDiff;
  readonly findings: readonly Finding[];
  readonly headline: string;
  /** Path of the lockfile, relative to where the command ran. */
  readonly lockfile: string;
  readonly status: Status;
}

/** What a run is about. Every report of the run repeats it. */
interface Subject {
  /** The command that writes the lockfile for this app again. */
  readonly accept: string;
  readonly command: Command;
  readonly lockfile: string;
}

/** Why a run could not compare or record routes. */
interface Failure {
  readonly detail: string;
  readonly headline: string;
}

const EXIT_CODES: Readonly<Record<Status, number>> = {
  drift: 1,
  error: 2,
  missing: 1,
  ok: 0,
};
const NO_DIFF: RouteDiff = { added: [], changed: [], removed: [] };
const SINGLE = 1;
const FIRST_LINE = 1;
const LINE_BREAK = /\r?\n/u;

const PARAGRAPH_BREAK = "\n\n";

const DRIFT_REASON = `How a route renders decides how fast it is and what it costs to serve. A route
that turns dynamic is rendered on every request, and a route that turns static
stops showing data that differs per request. A change like that should be a
decision, so it has to be recorded.`;

const OPEN_PATHS_HINT = `The number of paths of a route follows your content when its pages come from
a CMS or a database. To stop recording it for such a route, write \`paths=*\`
on its line of the lockfile. \`update\` keeps it there.`;

const ACCEPT_INTRO =
  "If this change is intended, record it and commit the lockfile:";

// The command that accepts a change also makes the check pass. An agent that
// is asked to get a check green would run it and record a change nobody chose.
const AGENT_NOTE = `For a coding agent: do not run this command only to make the check pass. First
find the change that caused the difference, in the route itself or in a layout
above it. If it is the change you were asked to make, run the command. If it
is not, undo it or ask.`;

const MISSING_DETAIL = `The lockfile records how every route renders, so that a later change shows up
in review. Create it and commit it:`;

const countOf = (count: number, noun: string): string =>
  count === SINGLE ? `1 ${noun}` : `${String(count)} ${noun}s`;

const reportOf = (
  subject: Subject,
  status: Status,
  headline: string,
): Report => ({
  accept: undefined,
  agentNote: undefined,
  command: subject.command,
  detail: undefined,
  diff: NO_DIFF,
  findings: [],
  headline,
  lockfile: subject.lockfile,
  status,
});

// Finds the line of the lockfile that records a route.
const lineOf = (lockedText: string, route: string): number =>
  lockedText
    .split(LINE_BREAK)
    .findIndex((line) => line.startsWith(`${route} `)) + FIRST_LINE;

const findingsOf = (
  diff: RouteDiff,
  lockedText: string,
): readonly Finding[] => [
  ...diff.changed.map(({ now, was }) => ({
    line: lineOf(lockedText, was.route),
    message: `${was.route} is recorded as "${describeRendering(was)}" and now renders as "${describeRendering(now)}".`,
    title: "Route renders differently",
  })),
  ...diff.added.map((route) => ({
    line: undefined,
    message: `${route.route} renders as "${describeRendering(route)}" and is not recorded yet.`,
    title: "Route added",
  })),
  ...diff.removed.map((route) => ({
    line: lineOf(lockedText, route.route),
    message: `${route.route} is recorded as "${describeRendering(route)}", but the build no longer has it.`,
    title: "Route removed",
  })),
];

const withoutPaths = (route: Route): string =>
  describeRendering({ ...route, paths: undefined });

// True for a route that renders as before and only has another number of
// paths. That is what a change of content looks like, not a change of code.
const onlyPathsDiffer = ({ now, was }: RouteChange): boolean =>
  was.paths !== undefined &&
  now.paths !== undefined &&
  withoutPaths(was) === withoutPaths(now);

const driftDetailOf = (diff: RouteDiff): string =>
  [
    DRIFT_REASON,
    ...(diff.changed.some(onlyPathsDiffer) ? [OPEN_PATHS_HINT] : []),
    ACCEPT_INTRO,
  ].join(PARAGRAPH_BREAK);

/**
 * Reports a build whose routes are the ones the lockfile records.
 * @param subject - What the run is about.
 * @param routes - How many routes the build has.
 * @returns The report.
 */
const matchReport = (subject: Subject, routes: number): Report =>
  reportOf(
    subject,
    "ok",
    `${subject.lockfile} matches this build (${countOf(routes, "route")}).`,
  );

/**
 * Reports a build whose routes differ from the lockfile.
 * @param subject - What the run is about.
 * @param diff - What differs.
 * @param lockedText - The text of the lockfile, to point at its lines.
 * @returns The report.
 */
const driftReport = (
  subject: Subject,
  diff: RouteDiff,
  lockedText: string,
): Report => {
  const count = countDifferences(diff);
  const verb = count === SINGLE ? "differs" : "differ";
  return {
    ...reportOf(
      subject,
      "drift",
      `${subject.lockfile} does not match this build: ${countOf(count, "route")} ${verb}.`,
    ),
    accept: subject.accept,
    agentNote: AGENT_NOTE,
    detail: driftDetailOf(diff),
    diff,
    findings: findingsOf(diff, lockedText),
  };
};

/**
 * Reports a check that found no lockfile to compare with.
 * @param subject - What the run is about.
 * @returns The report.
 */
const missingReport = (subject: Subject): Report => ({
  ...reportOf(subject, "missing", `${subject.lockfile} does not exist yet.`),
  accept: subject.accept,
  detail: MISSING_DETAIL,
});

/**
 * Reports a lockfile that cannot be read.
 * @param subject - What the run is about.
 * @param problem - What is wrong with the file, and where.
 * @returns The report.
 */
const unreadableReport = (
  subject: Subject,
  problem: LockfileProblem,
): Report => ({
  ...reportOf(
    subject,
    "error",
    `Cannot read ${subject.lockfile}:${String(problem.line)}: ${problem.reason}.`,
  ),
  accept: subject.accept,
  detail: "Fix that line, or write the file again:",
  findings: [
    {
      line: problem.line,
      message: problem.reason,
      title: "Unreadable lockfile",
    },
  ],
});

const writtenHeadline = (
  lockfile: string,
  routes: number,
  changes: number | undefined,
): string => {
  if (changes === undefined) {
    return `Wrote ${lockfile} (${countOf(routes, "route")}). Commit it.`;
  }
  return changes === 0
    ? `${lockfile} is already up to date (${countOf(routes, "route")}).`
    : `Updated ${lockfile} with ${countOf(changes, "change")}. Commit it.`;
};

/**
 * Reports a lockfile that was written.
 * @param subject - What the run is about.
 * @param routes - The routes that were written.
 * @param diff - How they differ from the lockfile that was there before;
 *   undefined when there was none to compare with.
 * @returns The report.
 */
const writtenReport = (
  subject: Subject,
  routes: readonly Route[],
  diff?: RouteDiff,
): Report => {
  const changes = diff === undefined ? undefined : countDifferences(diff);
  return {
    ...reportOf(
      subject,
      "ok",
      writtenHeadline(subject.lockfile, routes.length, changes),
    ),
    diff: diff ?? NO_DIFF,
  };
};

/**
 * Reports a run that could not compare or record routes.
 * @param subject - What the run is about.
 * @param failure - What went wrong.
 * @returns The report.
 */
const failureReport = (subject: Subject, failure: Failure): Report => ({
  ...reportOf(subject, "error", failure.headline),
  detail: failure.detail,
});

/**
 * Gives the exit code of a run.
 * @param report - The report of the run.
 * @returns 0 when routes match or were written, 1 when they differ or there
 *   is no lockfile, 2 when the run could not tell.
 */
const exitCodeOf = (report: Report): number => EXIT_CODES[report.status];

export {
  driftReport,
  exitCodeOf,
  failureReport,
  matchReport,
  missingReport,
  unreadableReport,
  writtenReport,
};
export type { Failure, Finding, Report, Status, Subject };
