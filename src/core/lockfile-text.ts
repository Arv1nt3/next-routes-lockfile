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
// The size of the markers outside a conflict.
const NO_CONFLICT = 0;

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

// What a walk over the lines of a file knows after a line: the size of the
// markers of the conflict it is in, and where a merge base of that conflict
// started, if one did.
interface Walk {
  readonly size: number;
  readonly start: number;
}

// Until the marker of a merge base, the walk does not know where one starts.
const NO_BASE_YET = -1;
// After the separator no merge base can start in the same conflict.
const PAST_THE_BASE = -2;
const OUTSIDE: Walk = { size: NO_CONFLICT, start: NO_BASE_YET };
const NEXT_LINE = 1;

const walkPast = (walk: Walk, line: string, index: number): Walk => {
  const { size, start } = walk;
  if (size === NO_CONFLICT) {
    const opened = CONFLICT_START.exec(line)?.[0].length ?? NO_CONFLICT;
    return { size: opened, start: NO_BASE_YET };
  }
  if (isMarker(line, ">", size)) {
    return OUTSIDE;
  }
  if (line === "=".repeat(size)) {
    return { size, start: PAST_THE_BASE };
  }
  const opens = start === NO_BASE_YET && isMarker(line, "|", size);
  return opens ? { size, start: index } : walk;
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
 * lockfile cannot hold, and nothing below it is left out.
 * @param lines - The lines of a file.
 * @returns The lines of both sides of every conflict, and all the others.
 */
const outsideMergeBases = (lines: readonly string[]): string[] => {
  const inBases = new Set<number>();
  let walk = OUTSIDE;
  for (const [index, line] of lines.entries()) {
    // The separator closes the merge base, if one started.
    if (walk.start > NO_BASE_YET && line === "=".repeat(walk.size)) {
      for (let at = walk.start; at < index; at += NEXT_LINE) {
        inBases.add(at);
      }
    }
    walk = walkPast(walk, line, index);
  }
  return lines.filter((_line, index) => !inBases.has(index));
};

export { findNul, hasSameLines, linesOf, NOT_UTF8, outsideMergeBases };
