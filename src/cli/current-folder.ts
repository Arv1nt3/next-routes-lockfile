import { isRecord } from "../shared/guards.js";
import process from "node:process";

// What Node.js says when the folder of the process was deleted or moved.
const NOT_FOUND = "ENOENT";

/**
 * Gives the folder the process runs in.
 *
 * A shell can stay in a folder that another program deleted. Asking for its
 * path then fails, which is a state of that shell, not an error of this
 * command, and the help and the version are printed without it.
 * @returns The absolute path of the folder, or undefined when it is gone.
 */
const currentFolder = (): string | undefined => {
  try {
    return process.cwd();
  } catch (error) {
    if (isRecord(error) && error["code"] === NOT_FOUND) {
      return undefined;
    }
    throw error;
  }
};

export { currentFolder };
