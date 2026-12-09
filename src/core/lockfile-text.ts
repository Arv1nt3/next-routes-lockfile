import type { LockfileProblem } from "./lockfile-header.js";

// Some editors, and Windows PowerShell 5.1, start a UTF-8 file with this mark.
// It says nothing about the content, so the file is read as if it were not
// there.
// Each side of a merge conflict may come from a file that started with one,
// so it is left out at the start of every line, not only of the first.
const BYTE_ORDER_MARK = /^﻿/u;
// A UTF-16 file holds a NUL byte beside every ASCII character. Those bytes
// are UTF-8 too, so only this tells such a file from UTF-8 text.
const NUL = "\u0000";
const FIRST_LINE = 1;
// Git may rewrite line endings on checkout, and old Mac editors end a line in
// a carriage return alone.
const LINE_BREAK = /\r\n|\r|\n/u;
// An editor may leave blanks at the end of a line, where nobody sees them.
// The last field of a lockfile line never ends in one, since a route is
// written with its white space encoded.
const TRAILING_BLANKS = /[ \t]+$/u;
// The marker that starts the merge base of a conflict, as Git writes it: a
// run of `|` as long as the attribute `conflict-marker-size` says (7 unless
// it is set), then the name of the base. No line of a lockfile starts with
// `|`.
const MERGE_BASE_START = /^\|+/u;
// The base ends at a line of as many `=` as the start marker has `|`.
const MERGE_BASE_END = "=";

/**
 * Why a lockfile that is not UTF-8 text is refused. Line numbers are
 * one-based, as editors show them, and the problem is the whole file.
 */
const NOT_UTF8: LockfileProblem = {
  kind: "encoding",
  line: FIRST_LINE,
  reason: "the file is not UTF-8 text, as a lockfile must be; save it as UTF-8",
};

/**
 * Tells whether text that was read as UTF-8 came from a UTF-8 file.
 * @param text - The content of a file, read as UTF-8.
 * @returns False for a file in UTF-16, whose bytes are UTF-8 too.
 */
const isUtf8Text = (text: string): boolean => !text.includes(NUL);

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

/**
 * Leaves out the merge base of each conflict. With `merge.conflictStyle` set
 * to `diff3` or `zdiff3`, Git writes the lines as they were before both
 * changes between a `|||||||` and a `=======` line, or longer or shorter
 * ones when `conflict-marker-size` is set. Neither side kept those lines.
 * @param lines - The lines of a file.
 * @returns The lines of both sides of every conflict, and all the others.
 */
const outsideMergeBases = (lines: readonly string[]): string[] => {
  const kept: string[] = [];
  // The size of the marker of the merge base the loop is in, and 0 outside
  // one. There the line it looks for is an empty one, which changes nothing.
  let markerSize = 0;
  for (const line of lines) {
    const start = MERGE_BASE_START.exec(line)?.[0];
    if (start !== undefined) {
      markerSize = start.length;
    } else if (line === MERGE_BASE_END.repeat(markerSize)) {
      markerSize = 0;
    }
    if (markerSize === 0) {
      kept.push(line);
    }
  }
  return kept;
};

export { hasSameLines, isUtf8Text, linesOf, NOT_UTF8, outsideMergeBases };
