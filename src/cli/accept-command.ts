import type { RunRequest } from "./args.js";
import type { System } from "./system.js";
import { runnerOf } from "./package-manager.js";
import { toPosix } from "../shared/files.js";
import { typedWordOf } from "../shared/shell.js";

/** Where a command is typed: the environment and the platform of the shell. */
type Shell = Pick<System, "environment" | "platform">;

// The command line takes a folder that starts with a dash only after `=`,
// where it cannot be the next option.
const dirWordsOf = (dir: string): readonly string[] => {
  const folder = toPosix(dir);
  return folder.startsWith("-") ? [`--dir=${folder}`] : ["--dir", folder];
};

/**
 * Gives the command that records the routes of the same app, built the same
 * way, as this person runs commands.
 *
 * It is written to be pasted into a shell of this platform, so a word that a
 * shell would not read as it is goes in quotes. The folder has forward
 * slashes, which every shell on Windows takes too.
 * @param request - What the command line asked for.
 * @param shell - The environment variables, which name the package manager
 *   that started the command, and the platform.
 * @returns The command line.
 */
const acceptCommandOf = (request: RunRequest, shell: Shell): string => {
  const words = [
    "update",
    ...(request.dir === undefined ? [] : dirWordsOf(request.dir)),
    ...(request.build.length > 0 ? ["--", ...request.build] : []),
  ];
  const typed = words
    .map((word) => typedWordOf(word, shell.platform))
    .join(" ");
  return `${runnerOf(shell.environment)} next-routes-lockfile ${typed}`;
};

export { acceptCommandOf };
