import type {
  LockfileProblem,
  LockfileProblemKind,
  Route,
} from "../core/lockfile.js";
import type { RouteChange, RouteDiff } from "../core/diff.js";
import type { Command } from "../cli/args.js";
import { countDifferences } from "../core/diff.js";
import { describeRendering } from "../core/lockfile.js";
import { routeLinesOf } from "../core/lockfile-lines.js";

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

const PARAGRAPH_BREAK = "\n\n";

// The lockfile records three things of a route, and the reason has to hold
// for a change of any of them.
const DRIFT_REASON = `How a route renders decides how fast it is, how fresh its data is and what it
costs to serve. Its mode (static, isr, ppr or dynamic), how often it is
revalidated and how many of its paths are prerendered can each change with a
small edit to the route or to a layout above it. A change like that should be
a decision, so it has to be recorded.`;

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

const UNREADABLE_DETAIL = "Fix that line, or write the file again:";

// Writing the file again with this version would throw away what the newer
// one recorded, so the report offers no command that does.
// The report does not know the package manager that installed the package,
// so the command is the one for npm, and the text says so.
const NEWER_FORMAT_DETAIL = `A newer version of next-routes-lockfile wrote this file, and this version
cannot read it. Install the newest version, then run this again. This is the
command for npm; with another package manager, add the same package:

    npm install --save-dev next-routes-lockfile@latest

With the action of next-routes-lockfile in GitHub Actions, raise the version
in its \`uses:\` line, or in its \`package\` input if the workflow sets one.`;

// A file in another encoding may be a lockfile that an editor saved so, and
// writing it again would lose what it records, so no command is offered.
const ENCODING_DETAIL = `The file is left as it is, since it may be a lockfile that an editor saved in
another encoding. Save it as UTF-8 text, then run this again.`;

const UNREADABLE_DETAILS: Readonly<Record<LockfileProblemKind, string>> = {
  content: UNREADABLE_DETAIL,
  encoding: ENCODING_DETAIL,
  format: NEWER_FORMAT_DETAIL,
};

const MISSING_DETAIL = `The lockfile records how every route renders, so that a later change shows up
in review. Create it and commit it:`;

/**
 * Counts things in words.
 * @param count - How many there are.
 * @param noun - What one of them is called.
 * @returns For example `1 route` or `3 routes`.
 */
const countOf = (count: number, noun: string): string =>
  count === SINGLE ? `1 ${noun}` : `${String(count)} ${noun}s`;

/**
 * Starts a report with what every report has. The rest is added per case.
 * @param subject - What the run is about.
 * @param status - How the run ended.
 * @param headline - The result, in one sentence.
 * @returns The report.
 */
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

const findingsOf = (
  diff: RouteDiff,
  lineOf: (route: string) => number | undefined,
): readonly Finding[] => [
  ...diff.changed.map(({ now, was }) => ({
    line: lineOf(was.route),
    message: `${was.route} is recorded as "${describeRendering(was)}" and now renders as "${describeRendering(now)}".`,
    title: "Route renders differently",
  })),
  ...diff.added.map((route) => ({
    line: undefined,
    message: `${route.route} renders as "${describeRendering(route)}" and is not recorded yet.`,
    title: "Route added",
  })),
  ...diff.removed.map((route) => ({
    line: lineOf(route.route),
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
  const lines = routeLinesOf(lockedText);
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
    findings: findingsOf(diff, (route) => lines.get(route)),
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
  accept: problem.kind === "content" ? subject.accept : undefined,
  detail: UNREADABLE_DETAILS[problem.kind],
  findings: [
    {
      line: problem.line,
      message: problem.reason,
      title: "Unreadable lockfile",
    },
  ],
});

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
  countOf,
  driftReport,
  exitCodeOf,
  failureReport,
  matchReport,
  missingReport,
  reportOf,
  unreadableReport,
};
export type { Failure, Finding, Report, Status, Subject };
