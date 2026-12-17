import type { FileHandle } from "node:fs/promises";
import type { Stats } from "node:fs";
import { failureOf } from "./errors.js";
import fs from "node:fs/promises";
import { isRecord } from "./guards.js";
import path from "node:path";
import { pathBytes } from "./physical-path.js";
import { randomUUID } from "node:crypto";

const NOT_FOUND = "ENOENT";
const NOT_A_FOLDER = "ENOTDIR";
const NO_BYTES = 0;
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

// A FIFO would block on open before we could inspect it. O_NONBLOCK with
// read-only access (zero) lets us check the handle itself. On Windows this
// flag is undefined, which gives open its default read-only mode.
const openForReading = async (
  file: string,
): Promise<FileHandle | undefined> => {
  try {
    return await fs.open(file, fs.constants.O_NONBLOCK);
  } catch (error) {
    if (isNotFound(error)) {
      return undefined;
    }
    throw error;
  }
};

const requireFile = (stats: Readonly<Pick<Stats, "isFile">>): void => {
  if (!stats.isFile()) {
    throw new Error("it is not a file");
  }
};

const bytesIfPresent = async (file: string): Promise<Buffer | undefined> => {
  const handle = await openForReading(file);
  if (handle === undefined) {
    return undefined;
  }
  try {
    requireFile(await handle.stat());
    return await handle.readFile();
  } finally {
    await handle.close();
  }
};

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
  const bytes = await bytesIfPresent(file);
  return bytes?.toString("utf8");
};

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
  const bytes = await bytesIfPresent(file);
  return bytes === undefined ? undefined : UTF8.decode(bytes);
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

type Permissions = Readonly<Pick<Stats, "uid" | "gid" | "mode">>;

// Giving another owner or group the same permission bits could expose data
// that used to be private. Check before any content reaches the new file.
const requireSameOwner = (
  original: Permissions,
  replacement: Permissions,
): void => {
  if (original.uid !== replacement.uid || original.gid !== replacement.gid) {
    throw new Error("replacement would change the owner or group");
  }
};

type Verify = () => Promise<void>;

interface Replacement {
  readonly original: Permissions | undefined;
  readonly text: string;
  readonly verify: Verify | undefined;
}

const fill = async (
  handle: Readonly<Pick<FileHandle, "stat" | "writeFile" | "chmod" | "close">>,
  { original, text }: Replacement,
): Promise<void> => {
  try {
    if (original !== undefined) {
      requireSameOwner(original, await handle.stat());
    }
    await handle.writeFile(text);
    if (original !== undefined) {
      // Restore permissions that the umask may have taken away.
      await handle.chmod(original.mode);
    }
  } finally {
    await handle.close();
  }
};

const replaceFile = async (
  file: string,
  replacement: Replacement,
): Promise<void> => {
  // A name that nothing else uses, in the same folder: a rename replaces a
  // file in one step only within one file system. It is as long whatever the
  // name of the file, which may already be as long as a name can be.
  const temporary = path.join(
    path.dirname(file),
    `.next-routes-lockfile-${randomUUID()}.tmp`,
  );
  // No cleanup until the exclusive open succeeds. An EEXIST after that
  // point, for instance on rename, still leaves our own file to remove.
  const handle = await fs.open(
    temporary,
    "wx",
    replacement.original?.mode ?? NEW_FILE_MODE,
  );
  try {
    await fill(handle, replacement);
    await replacement.verify?.();
    await fs.rename(temporary, file);
  } catch (error) {
    await failureOf(async () => {
      await fs.rm(temporary);
    });
    throw error;
  }
};

/**
 * Resolves a path without mistaking invalid bytes for a replacement character.
 * @param file - The path to follow.
 * @returns The real UTF-8 path.
 */
const realPathOf = async (file: string): Promise<string> =>
  UTF8.decode(await pathBytes(file, "realpath"));

// What a symbolic link holds, or undefined for a path that leads to nothing.
const linkIfPresent = async (file: string): Promise<string | undefined> => {
  try {
    return UTF8.decode(await pathBytes(file, "readlink"));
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
  // Basename discards a trailing separator. The kernel requires a folder
  // there, so creating the bare name as a file would leave the link broken.
  if (target.replaceAll("/", path.sep).endsWith(path.sep)) {
    throw new Error("the symbolic link names a folder");
  }
  const route = path.isAbsolute(target)
    ? target
    : `${await realPathOf(path.dirname(file))}${path.sep}${target}`;
  const folder = await realPathOf(path.dirname(route));
  return path.join(folder, path.basename(route));
};

/**
 * Writes a file in one step. The text goes to a new file beside it, which then
 * takes its place with the permissions of the old one, so a write that fails
 * or is cut off, as on a full disk, leaves the file as it was rather than half
 * written.
 *
 * A symbolic link keeps leading to its file, which is the one replaced, or
 * made when it is not there yet. A hard link cannot be replaced atomically
 * at every name, and truncating it in place risks losing all copies.
 * @param file - Path of the file.
 * @param text - Its new content.
 * @param verify - Check for concurrent changes just before replacement.
 */
const writeFileAtomically = async (
  file: string,
  text: string,
  verify?: Verify,
): Promise<void> => {
  const stats = await statsIfPresent(file);
  if (stats === undefined) {
    const target = await linkTargetOf(file);
    await (target === undefined
      ? replaceFile(file, { original: undefined, text, verify })
      : writeFileAtomically(target, text, verify));
    return;
  }
  requireFile(stats);
  if (stats.nlink > ONE_NAME) {
    throw new Error("remove the extra hard links before replacing this file");
  }
  await replaceFile(await realPathOf(file), { original: stats, text, verify });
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
  realPathOf,
  sizeIfPresent,
  toPosix,
  writeFileAtomically,
};
