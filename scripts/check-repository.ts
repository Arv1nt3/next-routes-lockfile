import { describeScan, findSuppressions } from "./suppressions.ts";
import type { Suppression } from "./suppressions.ts";
import fs from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

/** Where the result of the check is printed. */
interface Output {
  readonly write: (text: string) => unknown;
}

const EXIT_CLEAN = 0;
const EXIT_SUPPRESSED = 1;

// Lists what is committed and what would be: every file Git does not ignore.
// That covers a new file before its first commit, and leaves out build output.
const listFiles = async (root: string): Promise<string[]> => {
  const child = spawn(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root },
  );
  const listing = text(child.stdout);
  const complaint = text(child.stderr);
  const closed: readonly unknown[] = await once(child, "close");
  // Without this, a folder Git cannot list would pass as a clean repository.
  if (closed[0] !== 0) {
    const reason = await complaint;
    throw new Error(
      `Git could not list the files of ${root}: ${reason.trim()}`,
    );
  }
  const files = await listing;
  // A file in a merge conflict is listed once per version.
  return [...new Set(files.split("\0").filter((file) => file !== ""))];
};

// The code Node.js gives an error about a path that leads to nothing.
const NOT_FOUND = "ENOENT";

const isGone = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === NOT_FOUND;

// Git stores a symbolic link as the path it leads to, which no tool reads for
// comments, and lists the files at the other end on their own when it tracks
// them. Reading through the link would fail on a link to a folder.
const isLink = async (file: string): Promise<boolean> => {
  const stats = await fs.lstat(file);
  return stats.isSymbolicLink();
};

// Git still lists a file that was deleted and not staged yet. It has nothing
// left to check, and does not count, nor does a link. A file that is there
// and cannot be read fails the check: passing it would call a file clean that
// nobody read.
const scanFile = async (
  root: string,
  file: string,
): Promise<readonly Suppression[] | undefined> => {
  const target = path.join(root, file);
  try {
    if (await isLink(target)) {
      return undefined;
    }
    const content = await fs.readFile(target, "utf8");
    return findSuppressions(file, content);
  } catch (error) {
    if (isGone(error)) {
      return undefined;
    }
    throw new Error(`Could not read ${file} to check it.`, { cause: error });
  }
};

// A shell on macOS lets a program keep 256 files open by default, and Git can
// list more files than that. Reading a few at a time stays far below such a
// limit and still keeps the disk busy.
const READS_AT_ONCE = 32;

// Scans the files a batch at a time, from the given place in the list on.
// What each file holds keeps the place of the file in the list.
const scanFrom = async (
  root: string,
  files: readonly string[],
  start: number,
): Promise<(readonly Suppression[] | undefined)[]> => {
  const batch = files.slice(start, start + READS_AT_ONCE);
  if (batch.length === 0) {
    return [];
  }
  const found = await Promise.all(
    batch.map(async (file) => {
      const suppressions = await scanFile(root, file);
      return suppressions;
    }),
  );
  const rest = await scanFrom(root, files, start + READS_AT_ONCE);
  return [...found, ...rest];
};

/**
 * Fails when any file of a repository switches a check off or keeps a test
 * from running.
 * @param root - The folder of the repository.
 * @param output - Where to print the result.
 * @returns The exit code: 0 when nothing was found, 1 otherwise.
 */
const checkRepository = async (
  root: string,
  output: Output,
): Promise<number> => {
  const files = await listFiles(root);
  const found = await scanFrom(root, files, 0);
  const scanned = found.filter((suppressions) => suppressions !== undefined);
  const suppressions = scanned.flat();
  output.write(describeScan({ files: scanned.length, suppressions }));
  return suppressions.length === 0 ? EXIT_CLEAN : EXIT_SUPPRESSED;
};

export { checkRepository };
