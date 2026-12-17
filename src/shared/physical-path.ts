import fs from "node:fs/promises";
import path from "node:path";

const UNKNOWN_INODE = 0n;

type Operation = "realpath" | "readlink";

// A filesystem can simplify a/.. before following a symbolic link at a.
// The same simplification can affect stat, so check the input first. For
// other paths, compare the original with the entry a rename would replace.
const verifyPath = async (file: string, resolved: string): Promise<void> => {
  if (file.split(path.sep).includes("..")) {
    throw new Error(
      "cannot verify a parent directory through a text path. Use the physical path without '..'",
    );
  }
  const [original, entry] = await Promise.all([
    fs.stat(file, { bigint: true }),
    fs.lstat(resolved, { bigint: true }),
  ]);
  if (
    original.ino === UNKNOWN_INODE ||
    original.dev !== entry.dev ||
    original.ino !== entry.ino
  ) {
    throw new Error(
      "the resolved path does not identify the original file. Use the physical path without symbolic links",
    );
  }
};

/**
 * Reads the physical name or a link target. Keeps the original bytes
 * whenever the filesystem can provide them.
 * @param file - The path to inspect.
 * @param operation - Whether to resolve the path or read a link as stored.
 * @returns The path as bytes.
 */
const pathBytes = async (
  file: string,
  operation: Operation,
): Promise<Buffer> => {
  // Yarn Plug'n'Play can return text even for a request for bytes.
  // A replacement character may stand for lost bytes.
  const result: Promise<string | Buffer> = fs[operation](file, "buffer");
  const name = await result;
  if (typeof name !== "string") {
    return name;
  }
  if (!name.isWellFormed() || name.includes("\uFFFD")) {
    throw new Error(
      "the filesystem returned ambiguous text for a path. Use UTF-8 names without U+FFFD",
    );
  }
  if (operation === "realpath") {
    await verifyPath(file, name);
  } else if (path.dirname(name) !== ".") {
    // Only missing targets need readlink. A virtual directory can redirect
    // a write even when the OS sees a dangling link. There is no target
    // inode to compare with until the user creates the file.
    throw new Error(
      "cannot verify the parent directory of a missing link target. Create the intended file first",
    );
  }
  return Buffer.from(name);
};

export { pathBytes };
