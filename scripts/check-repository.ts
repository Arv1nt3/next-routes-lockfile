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

// Git still lists a file that was deleted and not staged yet. It has nothing
// left to check, and does not count. A file that is there and cannot be read
// fails the check: passing it would call a file clean that nobody read.
const scanFile = async (
  root: string,
  file: string,
): Promise<readonly Suppression[] | undefined> => {
  try {
    const content = await fs.readFile(path.join(root, file), "utf8");
    return findSuppressions(file, content);
  } catch (error) {
    if (isGone(error)) {
      return undefined;
    }
    throw new Error(`Could not read ${file} to check it.`, { cause: error });
  }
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
  const found = await Promise.all(
    files.map(async (file) => {
      const suppressions = await scanFile(root, file);
      return suppressions;
    }),
  );
  const scanned = found.filter((suppressions) => suppressions !== undefined);
  const suppressions = scanned.flat();
  output.write(describeScan({ files: scanned.length, suppressions }));
  return suppressions.length === 0 ? EXIT_CLEAN : EXIT_SUPPRESSED;
};

export { checkRepository };
