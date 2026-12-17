import { buffer, text } from "node:stream/consumers";
import { describeScan, findSuppressions } from "./suppressions.ts";
import type { Suppression } from "./suppressions.ts";
import fs from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import { spawn } from "node:child_process";

/** Where the result of the check is printed. */
interface Output {
  readonly write: (text: string) => unknown;
}

const EXIT_CLEAN = 0;
const EXIT_SUPPRESSED = 1;

// Lists what is committed and what would be: every file Git does not ignore,
// as a path from the folder. That covers a new file before its first commit,
// and leaves out build output.
const listFiles = async (root: string): Promise<string[]> => {
  const child = spawn(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, windowsHide: true },
  );
  const [closed, listing, reason] = await Promise.all([
    once(child, "close"),
    buffer(child.stdout),
    text(child.stderr),
  ]);
  // Without this, a folder Git cannot list would pass as a clean repository.
  if (closed[0] !== 0) {
    throw new Error(
      `Git could not list the files of ${root}: ${reason.trim()}`,
    );
  }
  // Git gives raw names separated by NUL. U+FEFF at the start belongs to
  // the first path, and replacing invalid bytes could select a different file.
  try {
    const files = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(listing);
    // A file in a merge conflict is listed once per version.
    return [...new Set(files.split("\0").filter((file) => file !== ""))];
  } catch (error) {
    throw new Error(
      "Git listed a path that is not valid UTF-8. The check cannot identify every file safely. Correct the name in the working tree or index and run `npm run suppressions` again.",
      { cause: error },
    );
  }
};

// The code Node.js gives an error about a path that leads to nothing.
const NOT_FOUND = "ENOENT";

const isGone = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === NOT_FOUND;

// Whether a path that Git lists is a file to read. A symbolic link is not:
// Git stores one as the path it leads to, which no tool reads for comments,
// and lists the files at the other end on their own when it tracks them.
// Anything else that is no file, such as a folder, a named pipe or a device in
// the place of a file, is refused before it is opened: a read of a pipe waits
// until something writes to it.
const isFileToRead = async (target: string): Promise<boolean> => {
  const stats = await fs.lstat(target);
  if (!stats.isFile() && !stats.isSymbolicLink()) {
    throw new Error("It is not a file.");
  }
  return stats.isFile();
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
    if (!(await isFileToRead(target))) {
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

type ScanResult = readonly Suppression[] | undefined;
type NextFile = () => readonly [number, string] | undefined;
type Store = (place: number, result: ScanResult) => void;

const readFiles = async (
  root: string,
  nextFile: NextFile,
  store: Store,
): Promise<void> => {
  const entry = nextFile();
  if (entry === undefined) {
    return;
  }
  const [place, file] = entry;
  store(place, await scanFile(root, file));
  await readFiles(root, nextFile, store);
};

// Scans every file with READS_AT_ONCE readers, each of which takes the next
// file of the list when it is done with one. What a file holds is kept at
// the place of the file in the list.
const scanAll = async (
  root: string,
  files: readonly string[],
): Promise<(readonly Suppression[] | undefined)[]> => {
  const found: (readonly Suppression[] | undefined)[] = [];
  // One list of what is left, which every reader takes from.
  const left = files.entries();
  await Promise.all(
    Array.from({ length: READS_AT_ONCE }, async () => {
      await readFiles(
        root,
        () => left.next().value,
        (place, result) => {
          found[place] = result;
        },
      );
    }),
  );
  return found;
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
  const found = await scanAll(root, files);
  const scanned = found.filter((suppressions) => suppressions !== undefined);
  const suppressions = scanned.flat();
  output.write(describeScan({ files: scanned.length, suppressions }));
  return suppressions.length === 0 ? EXIT_CLEAN : EXIT_SUPPRESSED;
};

export { checkRepository, listFiles };
