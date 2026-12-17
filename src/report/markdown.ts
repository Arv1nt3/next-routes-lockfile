import { countOf, lockfileIn } from "./report.js";
import { fenceFor, visibly } from "./quoting.js";
import {
  headlineOf,
  joinSections,
  outsideCheckout,
  plainly,
  renderPrompt,
} from "./render.js";
import { Buffer } from "node:buffer";
import type { Report } from "./report.js";
import type { RouteDiff } from "../core/diff.js";
import { describeRendering } from "../core/lockfile.js";
import { encodeRoute } from "../core/route-encoding.js";
import { largestPassing } from "../shared/numbers.js";

const TABLE_HEAD =
  "| Change | Route | Recorded | This build |\n| --- | --- | --- | --- |";
const NOTHING = "";
const LINE_BREAK = "\n";
const SECTION_BREAK = "\n\n";
// Four spaces start a block that Markdown shows as it is.
const CODE_BLOCK = /^ {4}/u;
// A line break, and the indent after it, that does not start an item of a
// list.
const BREAK_INSIDE = /\n(?!\s*- )\s*/gu;

// Letters, digits and a few signs mean nothing to Markdown or HTML wherever
// they stand. Every other character is written as a character reference:
// GitHub shows it as the character and never reads it as syntax.
const NOT_PLAIN = /[^\d ,/=A-Za-z✓✗-]/gu;

const SHORTEST_FENCE = 3;

/**
 * Writes text that comes from outside, such as the name of a route or a line
 * of a lockfile, so that GitHub shows it as it is. Unescaped, a `<` would
 * start a tag, a `|` would end a cell and a `*` would start bold text.
 * @param text - Any text.
 * @returns The text for use in Markdown.
 */
const escapeMarkdown = (text: string): string =>
  text.replaceAll(
    NOT_PLAIN,
    (character) => `&#${String(character.codePointAt(0))};`,
  );

// A path is written with its control characters as escapes. HTML takes the
// reference of a character from U+0080 to U+009F for another character, as
// `&#128;` for €, so a path would show as one that does not exist.
const code = (text: string): string =>
  `<code>${escapeMarkdown(visibly(text))}</code>`;

const fenced = (text: string, language: string): string => {
  const fence = fenceFor(text, SHORTEST_FENCE);
  return `${fence}${language}\n${text}\n${fence}`;
};

// GitHub shows a line break inside a paragraph of a comment as a break, so
// text wrapped for a terminal would show in ragged lines. In Markdown, a
// paragraph is one line, and so is each item of a list. A block indented as
// code, such as a command, stays as it is.
const unwrapParagraph = (paragraph: string): string =>
  CODE_BLOCK.test(paragraph)
    ? paragraph
    : paragraph.replaceAll(BREAK_INSIDE, " ");

const unwrap = (text: string): string =>
  text
    .split(SECTION_BREAK)
    .map((paragraph) => unwrapParagraph(paragraph))
    .join(SECTION_BREAK);

const row = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;

// A route is shown as the lockfile writes it: HTML would show a line break
// or a tab in it as a space.
const rowsOf = (diff: RouteDiff): readonly string[] => [
  ...diff.changed.map(({ now, was }) =>
    row([
      "changed",
      code(encodeRoute(was.route)),
      code(describeRendering(was)),
      code(describeRendering(now)),
    ]),
  ),
  ...diff.added.map((route) =>
    row([
      "added",
      code(encodeRoute(route.route)),
      NOTHING,
      code(describeRendering(route)),
    ]),
  ),
  ...diff.removed.map((route) =>
    row([
      "removed",
      code(encodeRoute(route.route)),
      code(describeRendering(route)),
      NOTHING,
    ]),
  ),
];

// A person reads the table. The prompt is for the agent they hand the failure
// to, so it stays folded away until they ask for it.
const promptBlock = (prompt: string): string =>
  [
    "<details>",
    "<summary>Prompt for a coding agent</summary>",
    "",
    fenced(prompt, "text"),
    "",
    "</details>",
  ].join(LINE_BREAK);

// A summary and a comment leave out the details of an error, which the log of
// the job has.
const EVIDENCE_NOTE =
  "The output of the command, in the log of the job, shows them.";

const leftOutNote = (routes: number): string =>
  `This report is too long for GitHub, so it leaves out ${countOf(routes, "route")}. The output of the command lists every route that differs.`;

/** Where the report is about, as paths from the root of the repository. */
interface Place {
  /** The lockfile. */
  readonly file: string;
  /** The folder the command ran in; empty for the root. */
  readonly folder: string;
  /** Workspace-relative name when the checkout sits below the workspace. */
  readonly key?: string;
}

// What a summary shows of its report. The rows and the prompt are the parts
// that grow with the app, so they are the parts that can be left out.
interface Shown {
  /** How many routes that differ have no row. */
  readonly leftOut: number;
  readonly prompt: string | undefined;
  readonly rows: readonly string[];
}

// The headline names the lockfile from where the command ran. A summary and
// a comment are read in the repository, so they name it from its root, as
// their heading does.
const headlineIn = (report: Report, file: string): string =>
  headlineOf(
    report.status,
    report.status === "error" && report.findings.length === 0
      ? report.headline
      : report.headline.replace(lockfileIn(report), () => visibly(file)),
    plainly,
  );

// Someone who copies the command from a comment runs it at the root of the
// repository, unless the comment says where the job ran it.
const acceptBlock = (
  accept: string,
  folder: string,
  powershell: boolean,
): string => {
  const block = fenced(accept, powershell ? "powershell" : "sh");
  if (outsideCheckout(folder)) {
    return `This command ran outside the checkout in ${code(folder)}. Reproduce the same directory layout before running it.${SECTION_BREAK}${block}`;
  }
  return folder === ""
    ? block
    : `Run it in ${code(folder)}:${SECTION_BREAK}${block}`;
};

const HEADING = "### next-routes-lockfile";

const headingOf = (place: Place): string =>
  `${HEADING}: ${code(place.key ?? place.file)}`;

// The blank line at the end keeps a report that is added after this one, in
// the same summary, from running into it.
const ended = (sections: readonly (string | undefined)[]): string =>
  `${joinSections(sections)}${LINE_BREAK}`;

const compose = (report: Report, place: Place, shown: Shown): string => {
  const { leftOut, prompt, rows } = shown;
  return ended([
    headingOf(place),
    `**${escapeMarkdown(headlineIn(report, place.file))}**`,
    rows.length > 0 ? [TABLE_HEAD, ...rows].join(LINE_BREAK) : NOTHING,
    leftOut > 0 ? leftOutNote(leftOut) : NOTHING,
    report.detail === undefined ? undefined : unwrap(report.detail),
    report.evidence === undefined ? undefined : EVIDENCE_NOTE,
    report.accept === undefined
      ? undefined
      : acceptBlock(report.accept, place.folder, report.powerShell === true),
    prompt === undefined ? undefined : promptBlock(prompt),
  ]);
};

const sizeOf = (text: string): number => Buffer.byteLength(text);

const TOO_LONG =
  "This report is too long for GitHub. The output of the command has all of it.";

// What is left when even the parts that do not grow with the app are too
// long, such as the details of an error: the headline, and where to read the
// rest. A headline or a path too long for that leaves them out too.
const shortForm = (report: Report, place: Place, room: number): string => {
  const named = ended([
    headingOf(place),
    `**${escapeMarkdown(headlineIn(report, place.file))}**`,
    TOO_LONG,
  ]);
  return sizeOf(named) <= room
    ? named
    : ended([
        HEADING,
        `**${escapeMarkdown(headlineOf(report.status, TOO_LONG, plainly))}**`,
      ]);
};

// The report without its prompt, with as many rows as fit. With every row it
// needs no note of what it leaves out, so it can fit where one row less and
// the note do not. Below that, each row makes the report longer, and the most
// rows that fit can be found by halving.
const withoutPrompt = (
  rows: readonly string[],
  drafted: (shown: Shown) => string,
  fits: (text: string) => boolean,
): string => {
  const withRows = (count: number): string =>
    drafted({
      leftOut: rows.length - count,
      prompt: undefined,
      rows: rows.slice(0, count),
    });
  return withRows(
    largestPassing(rows.length, (count) => fits(withRows(count))),
  );
};

/**
 * Renders a report as Markdown, for the summary page of a GitHub Actions job
 * and for a comment on a pull request.
 *
 * GitHub takes neither of them beyond a size, and a change in a root layout
 * can make every route of a large app differ at once. A report that is too
 * long loses its prompt first, then the rows that do not fit, and says how
 * many it left out. One that is too long even so says only that, and how the
 * run ended.
 * @param report - The report.
 * @param place - Where the report is about, in the repository.
 * @param room - The size in bytes that the Markdown may have. A room smaller
 *   than the shortest form of a report gets that form all the same.
 * @returns The Markdown.
 */
const summarize = (report: Report, place: Place, room: number): string => {
  const fits = (text: string): boolean => sizeOf(text) <= room;
  // The rows are written once: a change in a layout can change every route
  // of a large app, and a report that is too long is written again with some.
  const rows = rowsOf(report.diff);
  const drafted = (shown: Shown): string => compose(report, place, shown);
  // A full table takes priority over the prompt. Measuring every route
  // again for a prompt that cannot fit would dominate large summaries.
  const complete = drafted({ leftOut: 0, prompt: undefined, rows });
  if (fits(complete)) {
    const whole = drafted({
      leftOut: 0,
      prompt: renderPrompt(report, place.folder),
      rows,
    });
    return fits(whole) ? whole : complete;
  }
  const shown = withoutPrompt(rows, drafted, fits);
  return fits(shown) ? shown : shortForm(report, place, room);
};

export { summarize };
export type { Place };
