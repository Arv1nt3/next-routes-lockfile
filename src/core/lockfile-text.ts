import type { LockfileProblem } from "./lockfile-header.js";

// Some editors, and Windows PowerShell 5.1, start a UTF-8 file with this mark.
// It says nothing about the content, so the file is read as if it were not
// there.
// Each side of a merge conflict may come from a file that started with one,
// so it is left out at the start of every line, not only of the first.
const BYTE_ORDER_MARK = /^\u{FEFF}+/u;
const NUL = "\u0000";
const NOT_FOUND = -1;
const LAST = -1;
const FIRST_LINE = 1;
const ONE_LINE = 1;
// Git may rewrite line endings on checkout, and old Mac editors end a line in
// a carriage return alone.
const LINE_BREAK = /\r\n|\r|\n/u;
// An editor may leave blanks at the end of a line, where nobody sees them.
// The last field of a lockfile line never ends in one, since a route is
// written with its white space encoded.
// Start only at the first blank in each run. Retrying at every blank
// would make an interior run quadratic to scan.
const PADDING = /(?<![ \t])[ \t]+$/u;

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
    .map((line) => line.replace(BYTE_ORDER_MARK, "").replace(PADDING, ""));

const comparableText = (text: string): string => {
  const lines = linesOf(text);
  const last = lines.findLastIndex((line) => line !== "");
  return lines.slice(0, last + ONE_LINE).join("\n");
};

/**
 * Tells whether two texts give the same lines, so that what an editor or Git
 * changes without anyone seeing it, such as CRLF line endings, does not count.
 * @param text - The content of a file.
 * @param other - Another content.
 * @returns True when an editor would show the same lines.
 */
const hasSameLines = (text: string, other: string): boolean =>
  comparableText(text) === comparableText(other);

// Match only Git's entire marker, regardless of conflict-marker-size.
// A separator never carries a label.
const MARKER = /^(?:<+|\|+|>+)(?= |$)|^=+$/u;

const MARKER_LIKE = /^\s*[<|>=]/u;
const BASE = /^\|+/u;
const WILDCARD = " paths=*";
const ONE_HUNK = 1;
interface Hunk {
  readonly index: number;
  readonly width: number;
  base?: number;
  separated: boolean;
}

// A delimiter belongs to the innermost open hunk, even when every
// hunk uses the same width. An unmatched delimiter makes any automatic
// decision about a wildcard unreliable.
class Merge {
  readonly #stack: Hunk[] = [];
  readonly #bases = new Map<number, number>();
  readonly #widths = new Set<number>();
  readonly #last = new Map<number, number>();
  #broken: number | undefined;

  public get problem(): number | undefined {
    return this.#broken ?? this.#stack[0]?.index;
  }

  public unrecognized(line: string, index: number): void {
    if (MARKER_LIKE.test(line)) {
      this.#broken ??= index;
    }
  }

  public visit(marker: string, index: number): void {
    const [kind] = marker;
    const top = this.#stack.at(LAST);
    if (kind === "<") {
      this.#stack.push({ index, separated: false, width: marker.length });
    } else if (top?.width !== marker.length) {
      this.#broken ??= index;
    } else if (kind === ">") {
      this.#stack.pop();
      if (!top.separated) {
        this.#broken ??= index;
      }
    } else {
      this.#divide(top, kind === "=", index);
    }
  }

  #divide(top: Readonly<Hunk>, separator: boolean, index: number): void {
    if (top.separated) {
      this.#broken ??= index;
    } else if (separator) {
      this.#stack.splice(LAST, ONE_HUNK, { ...top, separated: true });
      // In a two-way merge the range to omit is empty.
      this.#bases.set(top.base ?? index, index);
      this.#last.set(top.width, index);
    } else if (top.base === undefined) {
      this.#stack.splice(LAST, ONE_HUNK, { ...top, base: index });
    } else {
      this.#broken ??= index;
    }
  }

  // A later merge can keep just the tail of an old conflict and the
  // head of the next. The result looks like two balanced hunks, but
  // a wildcard anywhere between them might belong to the same base.
  // Only an identical row outside every possible base settles that choice.
  public uncertain(lines: readonly string[]): number {
    const choices = new Set(
      this.sides(lines).filter((line) => line.endsWith(WILDCARD)),
    );
    for (const [index, line] of lines.entries()) {
      const base = BASE.exec(line);
      if (base !== null) {
        this.#widths.add(base[0].length);
      }
      if (this.#last.get(line.length) === index) {
        this.#widths.delete(line.length);
      }
      if (this.#widths.size === 0) {
        choices.delete(line);
      }
    }
    return lines.findIndex((line) => choices.has(line));
  }

  // With an unfinished opening marker inside a base the outer
  // separator may be the only one. Show that partial reading but
  // never use it to update a lockfile that holds a wildcard.
  public sides(lines: readonly string[]): string[] {
    const [outer] = this.#stack;
    if (outer?.base !== undefined) {
      const separator = lines.indexOf("=".repeat(outer.width), outer.base);
      if (separator !== NOT_FOUND) {
        this.#bases.set(outer.base, separator);
      }
    }
    let until = 0;
    return lines.filter((_line, index) => {
      if (index < until) {
        return false;
      }
      until = this.#bases.get(index) ?? index;
      return until === index;
    });
  }
}

const scanMarkers = (lines: readonly string[]): Merge => {
  const merge = new Merge();
  for (const [index, line] of lines.entries()) {
    const marker = MARKER.exec(line);
    if (marker === null) {
      merge.unrecognized(line, index);
    } else {
      merge.visit(marker[0], index);
    }
  }
  return merge;
};

/**
 * Refuses automatic recovery when an incomplete merge leaves the origin
 * of a wildcard uncertain. Without a wildcard, every row comes from the
 * build and the markers have no effect.
 * @param lines - The text split into lines.
 * @returns The first structural problem, if it could affect recovery.
 */
const conflictProblem = (
  lines: readonly string[],
): LockfileProblem | undefined => {
  if (!lines.some((line) => line.endsWith(WILDCARD))) {
    return undefined;
  }
  const merge = scanMarkers(lines);
  const at = merge.problem ?? merge.uncertain(lines);
  return at === NOT_FOUND
    ? undefined
    : {
        kind: "conflict",
        line: at + FIRST_LINE,
        reason: "ambiguous merge markers make it unsafe to recover paths=*",
      };
};

/**
 * Omits the base of each diff3 or zdiff3 conflict. Jumping straight to
 * the separator also skips any number of whole conflicts in that base.
 * @param lines - The lines of a file.
 * @returns The lines from both sides and all lines outside conflicts.
 */
const outsideMergeBases = (lines: readonly string[]): string[] =>
  scanMarkers(lines).sides(lines);

export {
  conflictProblem,
  findNul,
  hasSameLines,
  linesOf,
  NOT_UTF8,
  outsideMergeBases,
};
