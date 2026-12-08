import fs from "node:fs/promises";
import path from "node:path";

/**
 * Reads a text file that may not be there.
 * @param file - Path of the file.
 * @returns Its text, or undefined when it cannot be read.
 */
const readTextIfPresent = async (file: string): Promise<string | undefined> => {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return undefined;
  }
};

/**
 * Tells whether a path leads to a folder.
 * @param candidate - Any path.
 * @returns False for a file and for a path that does not exist.
 */
const isDirectory = async (candidate: string): Promise<boolean> => {
  try {
    const stats = await fs.stat(candidate);
    return stats.isDirectory();
  } catch {
    return false;
  }
};

/**
 * Writes a path with forward slashes, so that the same run prints the same
 * report on Windows as anywhere else.
 * @param file - A path with the separators of this system.
 * @returns The path with `/` between its parts.
 */
const toPosix = (file: string): string => file.split(path.sep).join("/");

export { isDirectory, readTextIfPresent, toPosix };
