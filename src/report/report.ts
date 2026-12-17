import type { RouteChange, RouteDiff } from "../core/diff.js";
import type { Command } from "../cli/args.js";
import type { Route } from "../core/lockfile.js";
import { countDifferences } from "../core/diff.js";
import { describeRendering } from "../core/lockfile.js";
import { encodeRoute } from "../core/route-encoding.js";
import { routeLinesOf } from "../core/lockfile-lines.js";
import { visibly } from "./quoting.js";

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
  /**
   * The details of an error, which only the output of the command shows. A
   * summary or a comment on GitHub is read by more people than the log of a
   * job, and an error may name what only the log should: the configuration
   * of the app, the folders of the machine, the services it reached.
   */
  readonly evidence: string | undefined;
  readonly findings: readonly Finding[];
  readonly headline: string;
  /** Path of the lockfile, relative to where the command ran. */
  readonly lockfile: string;
  readonly status: Status;
  /** The command uses the quoting rules of PowerShell on Windows. */
  readonly powerShell?: boolean;
}

/** What a run is about. Every report of the run repeats it. */
interface Subject {
  /** The command that writes the lockfile for this app again. */
  readonly accept: string;
  readonly command: Command;
  readonly lockfile: string;
}

/**
 * The part of a subject that every report repeats. A run that failed before
 * it knew more, such as one whose folder is gone, has only this.
 */
type Topic = Pick<Subject, "command" | "lockfile">;

/** Why a run could not compare or record routes. */
interface Failure {
  readonly detail: string;
  /** The details of an error, as in {@link Report}. */
  readonly evidence?: string | undefined;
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
on its line of the lockfile. \`update\` keeps it while the route still has a path count,
including zero. If the count disappears and returns, set the star again.`;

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

/**
 * Names the lockfile of a run in a sentence, with every character of its
 * path showing: a folder may hold a zero-width space or a line break. The
 * JSON report gives the path as it is.
 * @param topic - What the run is about.
 * @returns The path of the lockfile, quoted when it holds such a character.
 */
const lockfileIn = (topic: Topic): string => visibly(topic.lockfile);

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
  subject: Topic,
  status: Status,
  headline: string,
): Report => ({
  accept: undefined,
  agentNote: undefined,
  command: subject.command,
  detail: undefined,
  diff: NO_DIFF,
  evidence: undefined,
  findings: [],
  headline,
  lockfile: subject.lockfile,
  status,
});

// A route is named as the lockfile writes it, as on the line annotated.
const findingsOf = (
  diff: RouteDiff,
  lineOf: (route: string) => number | undefined,
): readonly Finding[] => [
  ...diff.changed.map(({ now, was }) => ({
    line: lineOf(was.route),
    message: `${encodeRoute(was.route)} is recorded as "${describeRendering(was)}" and now renders as "${describeRendering(now)}".`,
    title: "Route renders differently",
  })),
  ...diff.added.map((route) => ({
    line: undefined,
    message: `${encodeRoute(route.route)} renders as "${describeRendering(route)}" and is not recorded yet.`,
    title: "Route added",
  })),
  ...diff.removed.map((route) => ({
    line: lineOf(route.route),
    message: `${encodeRoute(route.route)} is recorded as "${describeRendering(route)}", but the build no longer has it.`,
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

/**
 * Explains the differences and how to review them in this environment.
 * @param diff - What changed in the build.
 * @param next - The safe next step for the reader.
 * @returns The explanation, including how to handle variable path counts.
 */
const driftDetailOf = (diff: RouteDiff, next: string = ACCEPT_INTRO): string =>
  [
    DRIFT_REASON,
    ...(diff.changed.some(onlyPathsDiffer) ? [OPEN_PATHS_HINT] : []),
    next,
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
    `${lockfileIn(subject)} matches this build (${countOf(routes, "route")}).`,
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
      `${lockfileIn(subject)} does not match this build: ${countOf(count, "route")} ${verb}.`,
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
  ...reportOf(subject, "missing", `${lockfileIn(subject)} does not exist yet.`),
  accept: subject.accept,
  detail: MISSING_DETAIL,
});

/**
 * Reports a run that could not compare or record routes.
 * @param subject - What the run is about.
 * @param failure - What went wrong.
 * @returns The report.
 */
const failureReport = (subject: Topic, failure: Failure): Report => ({
  ...reportOf(subject, "error", failure.headline),
  detail: failure.detail,
  evidence: failure.evidence,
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
  driftDetailOf,
  driftReport,
  exitCodeOf,
  failureReport,
  lockfileIn,
  matchReport,
  missingReport,
  reportOf,
};
export type { Failure, Finding, Report, Status, Subject, Topic };
