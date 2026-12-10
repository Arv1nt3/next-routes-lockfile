import type { LockfileProblem } from "./lockfile-header.js";

// Some editors, and Windows PowerShell 5.1, start a UTF-8 file with this mark.
// It says nothing about the content, so the file is read as if it were not
// there.
// Each side of a merge conflict may come from a file that started with one,
// so it is left out at the start of every line, not only of the first.
const BYTE_ORDER_MARK = /^\u{FEFF}/u;
const NUL = "\u0000";
const NOT_FOUND = -1;
const FIRST_LINE = 1;
// Git may rewrite line endings on checkout, and old Mac editors end a line in
// a carriage return alone.
const LINE_BREAK = /\r\n|\r|\n/u;
// An editor may leave blanks at the end of a line, where nobody sees them.
// The last field of a lockfile line never ends in one, since a route is
// written with its white space encoded.
const TRAILING_BLANKS = /[ \t]+$/u;
// The markers of a merge conflict, as Git writes them: a run of one
// character, as long as the attribute `conflict-marker-size` says (7 unless
// it is set), then nothing, or a space and a name. A conflict starts at a run
// of `<` and ends at one of `>`; the merge base, which the styles `diff3` and
// `zdiff3` show, starts at a run of `|` and ends at a line of `=`.
const CONFLICT_START = /^<+(?= |$)/u;

/**
 * Why a lockfile that is not UTF-8 text is refused. Line numbers are
 * one-based, as editors show them, and the problem is the whole file.
 */
const NOT_UTF8: LockfileProblem = {
  kind: "encoding",
  line: FIRST_LINE,
  reason: "the file is not UTF-8 text, as a lockfile must be; save it as UTF-8",
};

const HOLDS_NUL =
  "the line holds a NUL character, which no lockfile holds but a file in UTF-16 does; save the file as UTF-8 text without NUL characters";

/**
 * Finds a NUL character, which no lockfile holds. A file in UTF-16 holds one
 * beside every ASCII character, and those bytes are UTF-8 too, so only this
 * tells such a file from UTF-8 text.
 * @param text - The content of a file, read as UTF-8.
 * @returns The problem of the line with the first one, or undefined when the
 *   text holds none.
 */
const findNul = (text: string): LockfileProblem | undefined => {
  const at = text.indexOf(NUL);
  return at === NOT_FOUND
    ? undefined
    : {
        kind: "encoding",
        line: text.slice(0, at).split(LINE_BREAK).length,
        reason: HOLDS_NUL,
      };
};

/**
 * Splits text into lines as an editor shows them: without a byte order mark,
 * at LF, CRLF or CR, and without the spaces and tabs at the end of a line.
 * @param text - The content of a file.
 * @returns Its lines; the first one is line 1.
 */
const linesOf = (text: string): string[] =>
  text
    .split(LINE_BREAK)
    .map((line) =>
      line.replace(BYTE_ORDER_MARK, "").replace(TRAILING_BLANKS, ""),
    );

/**
 * Tells whether two texts give the same lines, so that what an editor or Git
 * changes without anyone seeing it, such as CRLF line endings, does not count.
 * @param text - The content of a file.
 * @param other - Another content.
 * @returns True when an editor would show the same lines.
 */
const hasSameLines = (text: string, other: string): boolean =>
  linesOf(text).join("\n") === linesOf(other).join("\n");

const isMarker = (line: string, mark: string, size: number): boolean => {
  const run = mark.repeat(size);
  return line === run || line.startsWith(`${run} `);
};

// Git writes the separator of a conflict without a name after it.
const isSeparator = (line: string, size: number): boolean =>
  line === "=".repeat(size);

// What a walk over the lines of a file knows about a conflict it is in: the
// size of its markers, and where its merge base started, if one did.
interface Conflict {
  readonly size: number;
  readonly start: number;
}

// The conflicts that a line is in, the outermost first. A merge that meets a
// file that still holds a conflict writes the old conflict inside one side of
// the new one.
type Walk = readonly Conflict[];

// Until the marker of a merge base, the walk does not know where one starts.
const NO_BASE_YET = -1;
// After the separator no merge base can start in the same conflict.
const PAST_THE_BASE = -2;
const NEXT_LINE = 1;

const isInBase = (conflict: Conflict): boolean => conflict.start > NO_BASE_YET;

// The conflicts a line leaves open when it ends one: the innermost conflict
// whose markers it ends, with every conflict inside that one.
const closedBy = (walk: Walk, line: string): Walk | undefined => {
  const at = walk.findLastIndex((conflict) =>
    isMarker(line, ">", conflict.size),
  );
  return at === NOT_FOUND ? undefined : walk.slice(0, at);
};

// Where the merge base of a conflict stands after a line, if the line is
// the separator or the marker of the merge base.
const baseAfter = (
  conflict: Conflict,
  line: string,
  index: number,
): Conflict | undefined => {
  if (isSeparator(line, conflict.size)) {
    return { ...conflict, start: PAST_THE_BASE };
  }
  const opens =
    conflict.start === NO_BASE_YET && isMarker(line, "|", conflict.size);
  return opens ? { ...conflict, start: index } : undefined;
};

// A test for a line that a walk looks for further down the file.
type Wanted = (line: string) => boolean;

const markerOf =
  (mark: string, size: number): Wanted =>
  (line) =>
    isMarker(line, mark, size);

const separatorOf =
  (size: number): Wanted =>
  (line) =>
    isSeparator(line, size);

// Whether lines that pass these tests stand in this order, from a line on.
const followFrom = (
  lines: readonly string[],
  wanted: readonly Wanted[],
  index: number,
): boolean => {
  const [first, ...others] = wanted;
  if (first === undefined) {
    return true;
  }
  const at = lines.findIndex((line, place) => place >= index && first(line));
  return at !== NOT_FOUND && followFrom(lines, others, at);
};

// A line of the file, with the lines around it.
interface Step {
  readonly index: number;
  readonly line: string;
  readonly lines: readonly string[];
}

// A merge base holds a whole conflict when the file it comes from still held
// one. Its markers may have the size of the conflict the base belongs to, so
// a marker there starts a conflict only when the rest of that conflict
// follows, its separator and its end, and after them the separator and the
// end of the conflict around it. A marker without them is an ordinary line
// of the merge base.
const opensIn = (around: Conflict, size: number, step: Step): boolean =>
  !isInBase(around) ||
  followFrom(
    step.lines,
    [
      markerOf("<", size),
      separatorOf(size),
      markerOf(">", size),
      separatorOf(around.size),
      markerOf(">", around.size),
    ],
    step.index,
  );

const walkPast = (walk: Walk, step: Step): Walk => {
  const closed = closedBy(walk, step.line);
  if (closed !== undefined) {
    return closed;
  }
  const innermost = walk.at(-NEXT_LINE);
  const changed = innermost && baseAfter(innermost, step.line, step.index);
  if (changed !== undefined) {
    return [...walk.slice(0, -NEXT_LINE), changed];
  }
  const size = CONFLICT_START.exec(step.line)?.[0].length;
  const opens =
    size !== undefined &&
    (innermost === undefined || opensIn(innermost, size, step));
  return opens ? [...walk, { size, start: NO_BASE_YET }] : walk;
};

/**
 * Leaves out the merge base of each conflict. With `merge.conflictStyle` set
 * to `diff3` or `zdiff3`, Git writes the lines as they were before both
 * changes between a `|||||||` and a `=======` line, or longer or shorter
 * ones when `conflict-marker-size` is set. Neither side kept those lines.
 *
 * Only a merge base inside a conflict counts, between the side before it and
 * the separator, with markers of the size that the conflict starts with. A
 * line that starts with `|` anywhere else is an ordinary line, which a
 * lockfile cannot hold, and nothing below it is left out. A conflict inside a
 * side of another one has a merge base of its own, which is left out too, and
 * a whole conflict inside a merge base is left out with it.
 * @param lines - The lines of a file.
 * @returns The lines of both sides of every conflict, and all the others.
 */
const outsideMergeBases = (lines: readonly string[]): string[] => {
  const inBases = new Set<number>();
  let walk: Walk = [];
  for (const [index, line] of lines.entries()) {
    const innermost = walk.at(-NEXT_LINE);
    // The separator closes the merge base, if one started.
    if (
      innermost !== undefined &&
      isInBase(innermost) &&
      isSeparator(line, innermost.size)
    ) {
      for (let at = innermost.start; at < index; at += NEXT_LINE) {
        inBases.add(at);
      }
    }
    walk = walkPast(walk, { index, line, lines });
  }
  return lines.filter((_line, index) => !inBases.has(index));
};

export { findNul, hasSameLines, linesOf, NOT_UTF8, outsideMergeBases };
