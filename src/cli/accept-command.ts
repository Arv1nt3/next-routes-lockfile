import type { Command, RunRequest } from "./args.js";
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

// The words after the name of the command: what to do, the folder of the app
// when one is named, and the build command when there is one.
const wordsOf = (
  command: Command,
  dir: string | undefined,
  build: readonly string[],
): readonly string[] => [
  command,
  ...(dir === undefined ? [] : dirWordsOf(dir)),
  ...(build.length > 0 ? ["--", ...build] : []),
];

// Written to be pasted into a shell of this platform, so a word that a shell
// would not read as it is goes in quotes. The folder has forward slashes,
// which every shell on Windows takes too.
const typedLineOf = (words: readonly string[], shell: Shell): string => {
  const typed = words
    .map((word) => typedWordOf(word, shell.platform))
    .join(" ");
  return `${runnerOf(shell.environment)} next-routes-lockfile ${typed}`;
};

/**
 * Gives the command that records the routes of the same app, built the same
 * way, as this person runs commands.
 * @param request - What the command line asked for.
 * @param shell - The environment variables, which name the package manager
 *   that started the command, and the platform.
 * @returns The command line, to be pasted into a shell of this platform.
 */
const acceptCommandOf = (request: RunRequest, shell: Shell): string =>
  typedLineOf(wordsOf("update", request.dir, request.build), shell);

/**
 * Gives a way to write the command line of this run again with another folder
 * and another build command, as this person runs commands.
 * @param request - What the command line asked for.
 * @param shell - The environment variables, which name the package manager
 *   that started the command, and the platform.
 * @returns A function that takes the folder of the app and the words of a
 *   build command and gives the command line, to be pasted into a shell of
 *   this platform.
 */
const rerunOf =
  (request: RunRequest, shell: Shell) =>
  (dir: string, build: readonly string[]): string =>
    typedLineOf(wordsOf(request.command, dir, build), shell);

export { acceptCommandOf, rerunOf };
