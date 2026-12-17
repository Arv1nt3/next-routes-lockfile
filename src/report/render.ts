import { ADVISORY_URL, ISSUES_URL } from "../shared/links.js";
import type { Failure, Report, Status } from "./report.js";
import { codeSpan, quoteBlock } from "./quoting.js";
import type { RouteDiff } from "../core/diff.js";
import { columnsOf } from "./columns.js";
import { describeRendering } from "../core/lockfile.js";
import { encodeRoute } from "../core/route-encoding.js";
import { inspect } from "node:util";
import { largestOf } from "../shared/numbers.js";
import path from "node:path";

/**
 * What a piece of the text report means. A terminal shows each meaning in a
 * colour of its own.
 */
type Tone =
  "added" | "changed" | "command" | "failure" | "note" | "removed" | "success";

/**
 * Colours a piece of text for the place it is printed to. Where colours do
 * not show (a pipe, a file, a log) it returns the text as it is.
 */
type Paint = (text: string, tone: Tone) => string;

// One difference between the build and the lockfile, as a line of the report.
interface ChangeLine {
  // The columns in which a terminal shows the route.
  readonly columns: number;
  // Every label has the same width, so that the routes line up.
  readonly label: string;
  readonly rendering: string;
  readonly route: string;
  readonly tone: Tone;
}

const JSON_FORMAT_VERSION = 1;
const JSON_INDENT = 2;
const SECTION_BREAK = "\n\n";

// A run that ends with exit code 0 gets a check mark, every other run a cross.
const PASSED = "✓";
const FAILED = "✗";
const MARKS: Readonly<Record<Status, string>> = {
  drift: FAILED,
  error: FAILED,
  missing: FAILED,
  ok: PASSED,
};
const TONES: Readonly<Record<Status, Tone>> = {
  drift: "failure",
  error: "failure",
  missing: "failure",
  ok: "success",
};

/**
 * Joins the parts of a message, leaving out the ones that are missing.
 * @param sections - The parts, in order.
 * @returns The parts with a blank line between them and a newline at the end.
 */
const joinSections = (sections: readonly (string | undefined)[]): string => {
  const present = sections.filter(
    (section) => section !== undefined && section !== "",
  );
  return `${present.join(SECTION_BREAK)}\n`;
};

// Paints nothing: for text that is read as it is, wherever it ends up.
const plainly: Paint = (text) => text;

// A route is shown as the lockfile writes it, so that a name with a line
// break or a tab stays on its own line, in its column. It is measured once
// here: a change in a layout can change every route of a large app.
const lineOf = (
  route: string,
  line: Pick<ChangeLine, "label" | "rendering" | "tone">,
): ChangeLine => {
  const written = encodeRoute(route);
  return { ...line, columns: columnsOf(written), route: written };
};

const changesOf = (diff: RouteDiff): readonly ChangeLine[] => [
  ...diff.changed.map(({ now, was }) =>
    lineOf(was.route, {
      label: "~ changed",
      rendering: `${describeRendering(was)} -> ${describeRendering(now)}`,
      tone: "changed",
    }),
  ),
  ...diff.added.map((route) =>
    lineOf(route.route, {
      label: "+ added  ",
      rendering: describeRendering(route),
      tone: "added",
    }),
  ),
  ...diff.removed.map((route) =>
    lineOf(route.route, {
      label: "- removed",
      rendering: describeRendering(route),
      tone: "removed",
    }),
  ),
];

// A single long route should not add thousands of spaces on every other
// line. Keep every name intact and bound only the alignment.
const ALIGNMENT_LIMIT = 64;
const changeLines = (diff: RouteDiff, paint: Paint): readonly string[] => {
  const changes = changesOf(diff);
  const width = largestOf(
    changes.map((change) => Math.min(ALIGNMENT_LIMIT, change.columns)),
    0,
  );
  return changes.map(
    ({ columns, label, rendering, route, tone }) =>
      `  ${paint(label, tone)}  ${route}${" ".repeat(Math.max(0, width - columns))}  ${rendering}`,
  );
};

// The first line of everything a run prints about its result. Its mark tells
// a run that passed from one that did not, also where colours do not show.
const headlineOf = (status: Status, text: string, paint: Paint): string =>
  paint(`${MARKS[status]} ${text}`, TONES[status]);

/**
 * Renders a report as text. A person reads it on a terminal, and so does
 * anything else that reads lines: the words are the same in a pipe and a log.
 * @param report - The report.
 * @param paint - Colours the parts of the text for where it is printed.
 * @returns The text to print.
 */
const renderText = (report: Report, paint: Paint): string =>
  joinSections([
    headlineOf(report.status, report.headline, paint),
    changeLines(report.diff, paint).join("\n"),
    report.detail,
    report.evidence,
    report.accept === undefined
      ? undefined
      : `  ${paint(report.accept, "command")}`,
    report.agentNote === undefined
      ? undefined
      : paint(report.agentNote, "note"),
  ]);

// A prompt copied from GitHub goes to an agent that starts at the root of the
// repository. The paths and commands of the report start in the folder the
// command ran in, and an `update` run anywhere else records another app.
// A job can start one level above its checkout or in a sibling folder.
const outsideCheckout = (folder: string): boolean =>
  folder === ".." || folder.startsWith("../") || path.isAbsolute(folder);

const placeOf = (folder: string): string => {
  if (outsideCheckout(folder)) {
    return ` The command ran outside the checkout in ${codeSpan(folder)}. Reproduce the same directory layout before using these paths.`;
  }
  return folder === ""
    ? ""
    : ` It ran in the folder ${codeSpan(folder)} of the repository: run the commands of the report there, where its paths start.`;
};

/**
 * Renders a report as a prompt: text that can be handed to a coding agent as
 * it is, and that says what the agent has to do about the report.
 * @param report - The report.
 * @param folder - For a prompt read away from where the command ran, such as
 *   on GitHub: that folder, from the root of the repository. Empty for none.
 * @returns The prompt, or undefined for a report an agent has no part in.
 */
const renderPrompt = (report: Report, folder = ""): string | undefined =>
  report.agentNote === undefined
    ? undefined
    : `\`next-routes-lockfile ${report.command}\` failed for this Next.js app.${placeOf(folder)} This is its report:${SECTION_BREAK}${renderText(report, plainly).trimEnd()}`;

/**
 * Renders a report as JSON, for scripts and other tools.
 * @param report - The report.
 * @returns The JSON text to print.
 */
const renderJson = (report: Report): string => {
  const { diff } = report;
  const document = {
    accept: report.accept,
    added: diff.added.map((route) => ({
      now: describeRendering(route),
      route: route.route,
    })),
    changed: diff.changed.map(({ now, was }) => ({
      now: describeRendering(now),
      route: was.route,
      was: describeRendering(was),
    })),
    command: report.command,
    detail: report.detail,
    evidence: report.evidence,
    lockfile: report.lockfile,
    message: report.headline,
    prompt: renderPrompt(report),
    removed: diff.removed.map((route) => ({
      route: route.route,
      was: describeRendering(route),
    })),
    status: report.status,
    version: JSON_FORMAT_VERSION,
  };
  return `${JSON.stringify(document, undefined, JSON_INDENT)}\n`;
};

/**
 * Describes a command line that cannot be read.
 * @param problem - What is wrong with it.
 * @param invocation - How to start this installation of the command.
 * @param paint - Colours the parts of the text for where it is printed.
 * @returns The text to print.
 */
const describeUsageError = (
  problem: string,
  invocation: string,
  paint: Paint,
): string =>
  `${headlineOf("error", problem, paint)}\nRun \`${invocation} --help\` to see how it is used.\n`;

/**
 * Describes a defect of next-routes-lockfile, which the person is asked to
 * report with the details of the error.
 * @param headline - What could not be done, in one sentence.
 * @param details - The details of the error, of one line or more.
 * @returns The failure.
 */
const defectOf = (headline: string, details: string): Failure => ({
  detail: `This is a bug. Please report it at ${ISSUES_URL} with the details of the error below, after you take out what is private, such as paths and settings of your app. Report a problem that touches security at ${ADVISORY_URL} instead, where only the maintainers read it. The details of the error:`,
  evidence: quoteBlock(details.trimEnd()),
  headline,
});

/**
 * Describes an error that next-routes-lockfile did not expect, as the failure
 * of a run.
 * @param error - What was thrown.
 * @returns What happened, and where to report it with which details.
 */
const bugOf = (error: unknown): Failure =>
  defectOf(
    "next-routes-lockfile ran into an unexpected error.",
    inspect(error),
  );

/**
 * Describes an error that next-routes-lockfile did not expect, before it knew
 * what the run was about.
 * @param error - What was thrown.
 * @param paint - Colours the parts of the text for where it is printed.
 * @returns The text to print.
 */
const describeBug = (error: unknown, paint: Paint): string => {
  const bug = bugOf(error);
  return joinSections([
    headlineOf("error", bug.headline, paint),
    bug.detail,
    bug.evidence,
  ]);
};

export {
  bugOf,
  defectOf,
  describeBug,
  describeUsageError,
  headlineOf,
  joinSections,
  outsideCheckout,
  plainly,
  renderJson,
  renderPrompt,
  renderText,
};
export type { Paint, Tone };
