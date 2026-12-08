import fs from "node:fs/promises";
import { isRecord } from "./guards.js";
import path from "node:path";

// The code Node.js gives an error about a path that leads to nothing.
const NOT_FOUND = "ENOENT";

/**
 * Reads a text file that may not be there.
 *
 * Only a file that does not exist reads as nothing. A file that is there and
 * cannot be read, such as a folder with that name, is an error: taking it for
 * a missing file would hide what is wrong.
 * @param file - Path of the file.
 * @returns Its text, or undefined when there is no such file.
 */
const readTextIfPresent = async (file: string): Promise<string | undefined> => {
  try {
    return await fs.readFile(file, "utf8");
  } catch (error) {
    if (isRecord(error) && error["code"] === NOT_FOUND) {
      return undefined;
    }
    throw error;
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
