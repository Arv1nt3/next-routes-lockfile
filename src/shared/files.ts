import type { Stats } from "node:fs";
import { failureOf } from "./errors.js";
import fs from "node:fs/promises";
import { isRecord } from "./guards.js";
import path from "node:path";
import { randomUUID } from "node:crypto";

// The codes Node.js gives an error about a path that leads to nothing, and
// about one that goes on below a file as if the file were a folder.
const NOT_FOUND = "ENOENT";
const NOT_A_FOLDER = "ENOTDIR";
// The code of an error about a file that is there already.
const ALREADY_THERE = "EEXIST";
const NO_BYTES = 0;
// The number of names of a file that no hard link shares.
const ONE_NAME = 1;
// The mode Node.js gives a new file, before the umask of the process takes
// permissions away from it.
const NEW_FILE_MODE = 0o666;
// Throws for bytes that are not UTF-8. A byte order mark stays in the text, as
// when Node.js reads a file as UTF-8.
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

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

// What the system says about a file that may not be there.
const statsIfPresent = async (file: string): Promise<Stats | undefined> => {
  try {
    return await fs.stat(file);
  } catch (error) {
    if (isNotFound(error)) {
      return undefined;
    }
    throw error;
  }
};

/**
 * Reads a file that may not be there and must be UTF-8 text, as
 * {@link readTextIfPresent} does, but refuses a byte that is not UTF-8
 * instead of reading a replacement character for it. A file can hold that
 * character too, so only the bytes tell the two apart.
 *
 * Only a regular file is read, through a symbolic link too. A named pipe or a
 * device at that path could keep the read waiting for an end that never
 * comes.
 * @param file - Path of the file.
 * @returns Its text, or undefined when there is no such file.
 * @throws {TypeError} With the code `ERR_ENCODING_INVALID_ENCODED_DATA` when a
 *   byte of the file is not UTF-8.
 * @throws {Error} When the path leads to something other than a file, such as
 *   a folder.
 */
const readUtf8IfPresent = async (file: string): Promise<string | undefined> => {
  const stats = await statsIfPresent(file);
  if (stats === undefined) {
    return undefined;
  }
  if (!stats.isFile()) {
    throw new Error("it is not a file");
  }
  return UTF8.decode(await fs.readFile(file));
};

/**
 * Gives the size of a file that may not be there yet.
 * @param file - Path of the file.
 * @returns Its size in bytes, 0 when there is no such file.
 */
const sizeIfPresent = async (file: string): Promise<number> => {
  const stats = await statsIfPresent(file);
  return stats?.size ?? NO_BYTES;
};

// Puts a new file with the text in place of `file`, with the mode given, or
// that of a new file when none is. `chmod` takes only the permissions from a
// mode, not the bits that say what kind of file it is.
const replaceFile = async (
  file: string,
  text: string,
  mode?: number,
): Promise<void> => {
  // A name that nothing else uses, in the same folder: a rename replaces a
  // file in one step only within one file system. It is as long whatever the
  // name of the file, which may already be as long as a name can be.
  const temporary = path.join(
    path.dirname(file),
    `.next-routes-lockfile-${randomUUID()}.tmp`,
  );
  try {
    // The new file is never one that was there already, and it has the
    // permissions of the old one from the start: text that only its owner
    // may read is never in a file that others may read, not even for a
    // moment. The umask can only take more permissions away.
    await fs.writeFile(temporary, text, {
      flag: "wx",
      mode: mode ?? NEW_FILE_MODE,
    });
    if (mode !== undefined) {
      await fs.chmod(temporary, mode);
    }
    await fs.rename(temporary, file);
  } catch (error) {
    // A file that was there already under that name is someone else's.
    if (!hasCode(error, ALREADY_THERE)) {
      await failureOf(async () => {
        await fs.rm(temporary);
      });
    }
    throw error;
  }
};

// What a symbolic link holds, or undefined for a path that leads to nothing.
const linkIfPresent = async (file: string): Promise<string | undefined> => {
  try {
    return await fs.readlink(file);
  } catch (error) {
    if (isNotFound(error)) {
      return undefined;
    }
    throw error;
  }
};

// Where a symbolic link leads, also when nothing is there yet, or undefined
// for a path that leads to nothing at all. A relative target starts from the
// folder that really holds the link. The system then finds the folder of the
// target as it does when it follows the link, so the path goes to it as it
// is: on Linux and macOS, `..` after a link to a folder goes up from where
// that link leads, not back to where it is.
const linkTargetOf = async (file: string): Promise<string | undefined> => {
  const target = await linkIfPresent(file);
  if (target === undefined) {
    return undefined;
  }
  const route = path.isAbsolute(target)
    ? target
    : `${await fs.realpath(path.dirname(file))}${path.sep}${target}`;
  const folder = await fs.realpath(path.dirname(route));
  return path.join(folder, path.basename(route));
};

/**
 * Writes a file in one step. The text goes to a new file beside it, which then
 * takes its place with the permissions of the old one, so a write that fails
 * or is cut off, as on a full disk, leaves the file as it was rather than half
 * written.
 *
 * A symbolic link keeps leading to its file, which is the one replaced, or
 * made when it is not there yet. A file with several names, from hard links,
 * is written where it is instead: a new file would take only one of the
 * names, and the others would keep the old text.
 * @param file - Path of the file.
 * @param text - Its new content.
 */
const writeFileAtomically = async (
  file: string,
  text: string,
): Promise<void> => {
  const stats = await statsIfPresent(file);
  if (stats === undefined) {
    const target = await linkTargetOf(file);
    await (target === undefined
      ? replaceFile(file, text)
      : writeFileAtomically(target, text));
  } else if (stats.nlink > ONE_NAME) {
    await fs.writeFile(file, text);
  } else {
    await replaceFile(await fs.realpath(file), text, stats.mode);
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
  readUtf8IfPresent,
  sizeIfPresent,
  toPosix,
  writeFileAtomically,
};
