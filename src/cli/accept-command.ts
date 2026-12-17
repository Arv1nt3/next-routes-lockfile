import type { Command, RunRequest } from "./args.js";
import type { System } from "./system.js";
import { VERSION } from "./version.js";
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

/**
 * The Action installs its own package independently of the checkout. An
 * archive may be unpublished, so use the local install of the same archive.
 * @param shell - The shell whose environment identifies the installation.
 * @returns The command up to and including the package name or binary.
 */
const invocationOf = (shell: Shell): string => {
  const { environment } = shell;
  const source = environment["NEXT_ROUTES_LOCKFILE_ACTION"];
  if (source === "registry") {
    return `npx next-routes-lockfile@${VERSION}`;
  }
  return source === "archive"
    ? "./node_modules/.bin/next-routes-lockfile"
    : `${runnerOf(environment)} next-routes-lockfile`;
};

// Written to be pasted into a shell of this platform, so a word that a shell
// would not read as it is goes in quotes. The folder has forward slashes,
// which every shell on Windows takes too.
const typedLineOf = (words: readonly string[], shell: Shell): string => {
  const typed = words
    .map((word) => typedWordOf(word, shell.platform))
    .join(" ");
  return `${invocationOf(shell)} ${typed}`;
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

export { acceptCommandOf, invocationOf, rerunOf };
