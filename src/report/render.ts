import type { Failure, Report, Status } from "./report.js";
import { columnsOf, padToColumns } from "./columns.js";
import type { RouteDiff } from "../core/diff.js";
import { describeRendering } from "../core/lockfile.js";
import { inspect } from "node:util";
import { largestOf } from "../shared/numbers.js";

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
  // Every label has the same width, so that the routes line up.
  readonly label: string;
  readonly rendering: string;
  readonly route: string;
  readonly tone: Tone;
}

/** Where a defect of next-routes-lockfile is reported. */
const ISSUES_URL = "https://github.com/Arv1nt3/next-routes-lockfile/issues";

const JSON_FORMAT_VERSION = 1;
const JSON_INDENT = 2;
const SECTION_BREAK = "\n\n";
const BLOCK_INDENT = "    ";
// The start of every line that has something on it.
const LINE_START = /^(?=.)/gmu;
const BACKTICK = "`";
const BACKTICK_RUNS = /`+/gu;
const ONE_MORE = 1;
const SHORTEST_SPAN = 1;
// A name that Markdown would change at an end of a code span without a space
// there.
const PADDED = /^[\s`]|[\s`]$/u;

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

/**
 * Sets text that comes from outside, such as a command or the words of an
 * error, apart from the words around it. A terminal shows it indented.
 * Markdown takes four spaces for a block that it shows as it is, so that
 * nothing in the text is read as syntax.
 * @param text - The text, of one line or more.
 * @returns The text with every line indented.
 */
const quoteBlock = (text: string): string =>
  text.replaceAll(LINE_START, BLOCK_INDENT);

/**
 * Gives a run of backticks longer than every run in a text, so that Markdown
 * does not end a code span or a fenced block inside the text.
 * @param text - What the backticks enclose.
 * @param shortest - The fewest backticks to give.
 * @returns The backticks.
 */
const fenceFor = (text: string, shortest: number): string => {
  const runs = text.match(BACKTICK_RUNS) ?? [];
  const lengths = runs.map((run) => run.length + ONE_MORE);
  return BACKTICK.repeat(largestOf(lengths, shortest));
};

/**
 * Sets a name that comes from outside, such as a folder, between backticks.
 * Markdown shows what a code span holds as it is, so a name that has
 * backticks of its own gets more of them around it, and a space inside each
 * end when it starts or ends with a backtick or a space, which Markdown takes
 * off again.
 * @param text - The name.
 * @returns The name in a code span.
 */
const codeSpan = (text: string): string => {
  const fence = fenceFor(text, SHORTEST_SPAN);
  const padding = PADDED.test(text) ? " " : "";
  return `${fence}${padding}${text}${padding}${fence}`;
};

// Paints nothing: for text that is read as it is, wherever it ends up.
const plainly: Paint = (text) => text;

const changesOf = (diff: RouteDiff): readonly ChangeLine[] => [
  ...diff.changed.map(({ now, was }): ChangeLine => ({
    label: "~ changed",
    rendering: `${describeRendering(was)} -> ${describeRendering(now)}`,
    route: was.route,
    tone: "changed",
  })),
  ...diff.added.map((route): ChangeLine => ({
    label: "+ added  ",
    rendering: describeRendering(route),
    route: route.route,
    tone: "added",
  })),
  ...diff.removed.map((route): ChangeLine => ({
    label: "- removed",
    rendering: describeRendering(route),
    route: route.route,
    tone: "removed",
  })),
];

// The routes are padded to the widest one on a terminal, so that how they
// render lines up in a column of its own, also after a route in Japanese.
const changeLines = (diff: RouteDiff, paint: Paint): readonly string[] => {
  const changes = changesOf(diff);
  const width = largestOf(
    changes.map((change) => columnsOf(change.route)),
    0,
  );
  return changes.map(
    ({ label, rendering, route, tone }) =>
      `  ${paint(label, tone)}  ${padToColumns(route, width)}  ${rendering}`,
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
const placeOf = (folder: string): string =>
  folder === ""
    ? ""
    : ` It ran in the folder ${codeSpan(folder)} of the repository: run the commands of the report there, where its paths start.`;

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
 * @param runner - What runs the command of an installed package, such as
 *   `npx`, which a local install needs in front of the name.
 * @param paint - Colours the parts of the text for where it is printed.
 * @returns The text to print.
 */
const describeUsageError = (
  problem: string,
  runner: string,
  paint: Paint,
): string =>
  `${headlineOf("error", problem, paint)}\nRun \`${runner} next-routes-lockfile --help\` to see how it is used.\n`;

/**
 * Describes an error that next-routes-lockfile did not expect, as the failure
 * of a run.
 * @param error - What was thrown.
 * @returns What happened, and where to report it with which details.
 */
const bugOf = (error: unknown): Failure => ({
  detail: `This is a bug. Please report it at ${ISSUES_URL} with these details:${SECTION_BREAK}${quoteBlock(inspect(error))}`,
  headline: "next-routes-lockfile ran into an unexpected error.",
});

/**
 * Describes an error that next-routes-lockfile did not expect, before it knew
 * what the run was about.
 * @param error - What was thrown.
 * @param paint - Colours the parts of the text for where it is printed.
 * @returns The text to print.
 */
const describeBug = (error: unknown, paint: Paint): string => {
  const bug = bugOf(error);
  return joinSections([headlineOf("error", bug.headline, paint), bug.detail]);
};

export {
  ISSUES_URL,
  bugOf,
  codeSpan,
  describeBug,
  describeUsageError,
  fenceFor,
  headlineOf,
  joinSections,
  plainly,
  quoteBlock,
  renderJson,
  renderPrompt,
  renderText,
};
export type { Paint, Tone };
