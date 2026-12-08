import type { Environment } from "../shared/environment.js";
import type { RunRequest } from "./args.js";
import { quoteWord } from "../shared/shell.js";
import { runnerOf } from "./package-manager.js";
import { toPosix } from "../shared/files.js";

/**
 * Gives the command that records the routes of the same app, built the same
 * way, as this person runs commands.
 *
 * It is written to be pasted into a shell, so a word that a shell would not
 * read as it is goes in quotes. The folder has forward slashes, which every
 * shell on Windows takes too.
 * @param request - What the command line asked for.
 * @param environment - The environment variables, which name the package
 *   manager that started the command.
 * @returns The command line.
 */
const acceptCommandOf = (
  request: RunRequest,
  environment: Environment,
): string => {
  const words = [
    "update",
    ...(request.dir === undefined ? [] : ["--dir", toPosix(request.dir)]),
    ...(request.build.length > 0 ? ["--", ...request.build] : []),
  ];
  const typed = words.map((word) => quoteWord(word)).join(" ");
  return `${runnerOf(environment)} next-routes-lockfile ${typed}`;
};

export { acceptCommandOf };
