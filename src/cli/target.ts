import type { Subject, Topic } from "../report/report.js";
import type { RunRequest } from "./args.js";
import type { System } from "./system.js";
import { acceptCommandOf } from "./accept-command.js";
import path from "node:path";
import { toPosix } from "../shared/files.js";

/** The app and the lockfile that one run works on. */
interface Target {
  /** Absolute path of the lockfile. */
  readonly file: string;
  /** Absolute path of the app. */
  readonly projectDir: string;
  readonly subject: Subject;
}

/** Where a command line was run. */
type Place = Pick<System, "cwd" | "environment" | "platform">;

const LOCKFILE_NAME = "next-routes.lock";

/**
 * Works out which app and which lockfile a request is about.
 * @param request - What the command line asked for.
 * @param place - The folder the command line was run in, its environment and
 *   its platform.
 * @returns The target. Its lockfile lives in the folder of the app: the
 *   current folder, or the one the command line names.
 */
const targetOf = (request: RunRequest, place: Place): Target => {
  const { cwd } = place;
  const projectDir = path.resolve(cwd, request.dir ?? "");
  const file = path.join(projectDir, LOCKFILE_NAME);
  return {
    file,
    projectDir,
    subject: {
      accept: acceptCommandOf(request, place),
      command: request.command,
      lockfile: toPosix(path.relative(cwd, file)),
    },
  };
};

/**
 * Names the lockfile of a request that was run in a folder that is gone, as
 * the request gives it: relative to that folder, which cannot be resolved.
 * @param request - What the command line asked for.
 * @returns The command and the lockfile.
 */
const topicWithoutFolder = (request: RunRequest): Topic => ({
  command: request.command,
  lockfile: toPosix(path.join(request.dir ?? "", LOCKFILE_NAME)),
});

export { targetOf, topicWithoutFolder };
export type { Target };
