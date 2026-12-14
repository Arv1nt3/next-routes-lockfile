import { failed, succeeded } from "../build/attempt.js";
import { readUtf8IfPresent, writeFileAtomically } from "../shared/files.js";
import type { Attempt } from "../build/attempt.js";
import type { Failure } from "../report/report.js";
import type { LockfileProblem } from "../core/lockfile.js";
import { NOT_UTF8 } from "../core/lockfile-text.js";
import type { Target } from "./target.js";
import { isRecord } from "../shared/guards.js";
import { lockfileIn } from "../report/report.js";
import { messageOf } from "../shared/errors.js";
import { visibly } from "../report/quoting.js";

// What Node.js says about bytes that are not text of the encoding asked for.
const NOT_TEXT = "ERR_ENCODING_INVALID_ENCODED_DATA";
const READ_DETAIL =
  "Check that it is a file that this command may read, then run this again.";
// The file is written beside itself first and then moved into place, so the
// folder has to take a new file too.
const WRITE_DETAIL =
  "Check that this command may write the file and the folder it is in, then run this again.";

/** A missing file before the build is also a baseline. */
interface Baseline {
  readonly value: string | LockfileProblem | undefined;
}

/**
 * Reads the lockfile of a target. A lockfile that is there and cannot be
 * opened, such as a folder with that name, is something for its owner to put
 * right, so it is a failure with a next step, not an error nobody expected.
 * @param target - The lockfile to read.
 * @param baseline - The result before building, when known.
 * @returns Its text, the problem of a file that is not UTF-8 text, undefined
 *   when there is no lockfile, or why it cannot be read.
 */
const readLockfile = async (
  target: Target,
  baseline?: Baseline,
): Promise<Attempt<string | LockfileProblem | undefined>> => {
  try {
    const text = await readUtf8IfPresent(target.file);
    if (baseline !== undefined && baseline.value !== text) {
      return failed(
        `${lockfileIn(target.subject)} changed during the build.`,
        "The comparison would use a different file. Review the change, stop any other writer, then run this again.",
      );
    }
    return succeeded(text);
  } catch (error) {
    // A file in another encoding may be a lockfile all the same, so it is not
    // a file this command cannot open but one it must not write over.
    if (isRecord(error) && error["code"] === NOT_TEXT) {
      return succeeded(NOT_UTF8);
    }
    return failed(
      `Cannot read ${lockfileIn(target.subject)}: ${visibly(messageOf(error))}.`,
      READ_DETAIL,
    );
  }
};

/**
 * Writes the lockfile of a target.
 * @param target - The lockfile to write.
 * @param text - What it is to hold.
 * @param before - The bytes used to decide what to write.
 * @returns Why it could not be written, or undefined when it was.
 */
const writeLockfile = async (
  target: Target,
  text: string,
  before: string | undefined,
): Promise<Failure | undefined> => {
  try {
    await writeFileAtomically(target.file, text, async () => {
      if ((await readUtf8IfPresent(target.file)) !== before) {
        throw new Error(
          "the file changed before replacement, so review the changes first",
        );
      }
    });
    if ((await readUtf8IfPresent(target.file)) !== text) {
      throw new Error("reading the file back did not give the new contents");
    }
  } catch (error) {
    if (isRecord(error) && error["code"] === NOT_TEXT) {
      return {
        detail: "Use a UTF-8 name for the link target, then run this again.",
        headline: `Cannot write ${lockfileIn(target.subject)} because the target path is not UTF-8.`,
      };
    }
    return {
      detail: WRITE_DETAIL,
      headline: `Cannot write ${lockfileIn(target.subject)}: ${visibly(messageOf(error))}.`,
    };
  }
  return undefined;
};

export { readLockfile, writeLockfile };
export type { Baseline };
