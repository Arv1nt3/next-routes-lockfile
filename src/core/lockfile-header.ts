import { quoted } from "../shared/quoted.js";

/**
 * What kind of problem keeps a lockfile from being read:
 * - `conflict`: a damaged row or ambiguous merge could lose a wildcard.
 * - `content`: a line is not what a lockfile holds, as with the markers of a
 *   merge conflict. Writing the file again repairs it.
 * - `encoding`: the file is not UTF-8 text, or holds a NUL character, as a
 *   file in UTF-16 does. It may be a lockfile that an editor saved in another
 *   encoding, so it must not be written over.
 * - `format`: a newer version of next-routes-lockfile wrote the file. What it
 *   recorded is unknown here, so it must not be written over.
 */
type LockfileProblemKind = "conflict" | "content" | "encoding" | "format";

/** Why a lockfile could not be read, and where. */
interface LockfileProblem {
  readonly kind: LockfileProblemKind;
  /** One-based line number. */
  readonly line: number;
  readonly reason: string;
}

const FORMAT_VERSION = 1;
const HEADER_PREFIX = "# next-routes-lockfile format ";
const HEADER = `${HEADER_PREFIX}${String(FORMAT_VERSION)}`;
const FORMAT_NAME = /^[1-9]\d*$/u;
// Line numbers in problems are one-based, as editors show them.
const FIRST_LINE = 1;

// The format that a header names, or undefined for a line that is no header.
const formatOf = (line: string): string | undefined =>
  line.startsWith(HEADER_PREFIX) ? line.slice(HEADER_PREFIX.length) : undefined;

// A format is a whole number, written as next-routes-lockfile writes it.
// Anything else, such as `2.1`, `0x10` or `Infinity`, names no format that
// any version wrote, so it is a line to fix and not one to upgrade for: it
// reads as NaN here, which is never newer, as a line that is no header does.
const isNewerFormat = (format: string | undefined): format is string =>
  Number(format?.match(FORMAT_NAME)?.[0]) > FORMAT_VERSION;

// Text from the file is quoted, so that a character in it that does not show
// as itself cannot change what a terminal or a log shows.
const describeFormat = (format: string): string =>
  `unsupported lockfile format ${quoted(format)}; this version of next-routes-lockfile reads format ${String(FORMAT_VERSION)}`;

/**
 * Finds the header of a format newer than this version reads. A file that a
 * newer version wrote must never be written over, also when something stands
 * above its header, such as the marker of a merge conflict, so every line
 * counts and not only the first.
 * @param lines - Every line of a lockfile.
 * @returns The problem of the first such header, or undefined when there is
 *   none.
 */
const findNewerFormat = (
  lines: readonly string[],
): LockfileProblem | undefined => {
  for (const [index, line] of lines.entries()) {
    const format = formatOf(line);
    if (isNewerFormat(format)) {
      return {
        kind: "format",
        line: index + FIRST_LINE,
        reason: describeFormat(format),
      };
    }
  }
  return undefined;
};

/**
 * Checks that the first line of a lockfile is the header of the format that
 * this version reads.
 * @param header - The first line of a lockfile.
 * @returns The problem of that line, or undefined when it is the header.
 */
const checkHeader = (header: string): LockfileProblem | undefined => {
  if (header === HEADER) {
    return undefined;
  }
  const format = formatOf(header);
  return {
    kind: "content",
    line: FIRST_LINE,
    reason:
      format === undefined
        ? `expected the first line to be "${HEADER}"`
        : describeFormat(format),
  };
};

/**
 * Puts lines into a lockfile: the header first, which names the format, and
 * a newline at the end.
 * @param lines - The lines below the header.
 * @returns The lockfile text.
 */
const withHeader = (lines: readonly string[]): string =>
  [HEADER, ...lines, ""].join("\n");

export { checkHeader, findNewerFormat, withHeader };
export type { LockfileProblem, LockfileProblemKind };
