import { failureOf } from "./errors.js";
import fs from "node:fs/promises";
import { isRecord } from "./guards.js";
import path from "node:path";
import { randomUUID } from "node:crypto";

// The codes Node.js gives an error about a path that leads to nothing, and
// about one that goes on below a file as if the file were a folder.
const NOT_FOUND = "ENOENT";
const NOT_A_FOLDER = "ENOTDIR";
const NO_BYTES = 0;

const hasCode = (error: unknown, code: string): boolean =>
  isRecord(error) && error["code"] === code;

const isNotFound = (error: unknown): boolean => hasCode(error, NOT_FOUND);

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
    if (isNotFound(error)) {
      return undefined;
    }
    throw error;
  }
};

/**
 * Gives the size of a file that may not be there yet.
 * @param file - Path of the file.
 * @returns Its size in bytes, 0 when there is no such file.
 */
const sizeIfPresent = async (file: string): Promise<number> => {
  try {
    const stats = await fs.stat(file);
    return stats.size;
  } catch (error) {
    if (isNotFound(error)) {
      return NO_BYTES;
    }
    throw error;
  }
};

/**
 * Writes a file in one step. The text goes to a new file beside it, which then
 * takes its place, so a write that fails or is cut off, as on a full disk,
 * leaves the file as it was rather than half written.
 *
 * The file gets the permissions of a new file. Git keeps no permission of a
 * text file but the executable bit, which a lockfile never has.
 * @param file - Path of the file.
 * @param text - Its new content.
 */
const writeFileAtomically = async (
  file: string,
  text: string,
): Promise<void> => {
  // A name that nothing else uses, in the same folder: a rename replaces a
  // file in one step only within one file system.
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, text);
    await fs.rename(temporary, file);
  } catch (error) {
    await failureOf(async () => {
      await fs.rm(temporary);
    });
    throw error;
  }
};

/**
 * Tells whether a path leads to a folder.
 *
 * A path that cannot be looked at, such as one in a folder that the user may
 * not open, is an error: taking it for no folder would send the person to
 * look for the folder instead of at its permissions.
 * @param candidate - Any path.
 * @returns False for a file and for a path that leads to nothing.
 * @throws {Error} When the system cannot say what the path leads to.
 */
const isDirectory = async (candidate: string): Promise<boolean> => {
  try {
    const stats = await fs.stat(candidate);
    return stats.isDirectory();
  } catch (error) {
    if (isNotFound(error) || hasCode(error, NOT_A_FOLDER)) {
      return false;
    }
    throw error;
  }
};

/**
 * Writes a path with forward slashes, so that the same run prints the same
 * report on Windows as anywhere else.
 * @param file - A path with the separators of this system.
 * @returns The path with `/` between its parts.
 */
const toPosix = (file: string): string => file.split(path.sep).join("/");

export {
  isDirectory,
  readTextIfPresent,
  sizeIfPresent,
  toPosix,
  writeFileAtomically,
};
