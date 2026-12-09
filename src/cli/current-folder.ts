import type { Failure } from "../report/report.js";
import { isRecord } from "../shared/guards.js";
import { messageOf } from "../shared/errors.js";
import process from "node:process";

// What Node.js says when the folder of the process was deleted or moved.
const NOT_FOUND = "ENOENT";

const GONE: Failure = {
  detail:
    "It was deleted or moved after the shell went into it. Go to the folder of the app with `cd`, then run this again.",
  headline: "The current folder no longer exists.",
};

// A system can refuse the path of a folder that the process is in, such as
// one below a folder that the user may not open.
const unreadableFolder = (error: unknown): Failure => ({
  detail:
    "Let the user that runs this command open the folder and the folders above it, or go to the folder of the app with `cd`, then run this again.",
  headline: `Cannot read the path of the current folder: ${messageOf(error)}.`,
});

/**
 * Gives the folder the process runs in.
 *
 * A shell can stay in a folder that another program deleted, or that it may
 * no longer open. Asking for its path then fails, which is a state of that
 * shell, not an error of this command. The help and the version are printed
 * without the folder, and a run reports why it cannot start.
 * @returns The absolute path of the folder, or why it cannot be known.
 */
const currentFolder = (): string | Failure => {
  try {
    return process.cwd();
  } catch (error) {
    return isRecord(error) && error["code"] === NOT_FOUND
      ? GONE
      : unreadableFolder(error);
  }
};

export { currentFolder };
