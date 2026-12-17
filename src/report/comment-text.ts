import { Buffer } from "node:buffer";
import type { Place } from "./markdown.js";
import type { Report } from "./report.js";
import { createHash } from "node:crypto";
import { summarize } from "./markdown.js";

// GitHub takes no comment longer than this.
const COMMENT_ROOM = 65_536;
// The mark comes before the report, so a path that would make it longer than
// this is named in it by a digest. A path of forty folders of Chinese names
// would otherwise leave no room for the report, or make the comment too long.
const LONGEST_KEY = 1024;
const LINE_BREAK = "\n";

// Names a lockfile in the mark: by its path, which a person can read, or by
// a digest of it. A path that holds half of a surrogate pair has no URI form.
const keyOf = (file: string): string => {
  if (file.isWellFormed()) {
    const key = encodeURI(file);
    if (key.length <= LONGEST_KEY) {
      return key;
    }
  }
  return `sha256-${createHash("sha256").update(file).digest("hex")}`;
};

/**
 * Makes the mark that a comment about a lockfile starts with. It is hidden
 * in the comment, so that the next run finds the comment and writes over it
 * instead of adding another. Each lockfile of a repository has its own.
 * @param file - Path of the lockfile in this workspace.
 * @returns The mark.
 */
const markerOf = (file: string): string =>
  `<!-- next-routes-lockfile ${keyOf(file)} -->`;

/**
 * Writes the comment: the mark, then as much of the report as GitHub takes.
 * @param report - The report.
 * @param place - Where the report is about, in the repository.
 * @returns The text of the comment.
 */
const commentOf = (report: Report, place: Place): string => {
  const start = `${markerOf(place.key ?? place.file)}${LINE_BREAK}`;
  const room = COMMENT_ROOM - Buffer.byteLength(start);
  return `${start}${summarize(report, place, room)}`;
};

export { commentOf, markerOf };
