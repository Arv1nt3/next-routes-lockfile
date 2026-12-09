import type { Environment } from "../shared/environment.js";
import childProcess from "node:child_process";
import { once } from "node:events";

/** The process that builds an app. */
interface BuildCommand {
  readonly arguments: readonly string[];
  readonly cwd: string;
  /** A program, or a whole command line when `shell` is set. */
  readonly file: string;
  /**
   * Whether a shell runs the command, as it runs a command line of the user's
   * own. On Windows, npm is a `.cmd` file, which only a shell can start.
   */
  readonly shell: boolean;
  /** The command as a person would type it, for a message about it. */
  readonly text: string;
}

/**
 * How a build ended: the exit code of its process, 0 for a success, or the
 * name of the signal that stopped it, such as `SIGTERM`.
 */
type BuildExit = number | string;

/**
 * Runs a build and tells how it ended. Fails with the error of the system
 * when the build cannot even be started.
 */
type RunBuild = (
  command: BuildCommand,
  environment: Environment,
) => Promise<BuildExit>;

// What the build prints goes to the standard error stream, so the standard
// output carries nothing but the report and stays readable for other tools.
const STDERR = 2;

/**
 * Runs a build to its end, showing what it prints.
 * @param command - The process to start.
 * @param environment - Its environment variables.
 * @returns How the build ended. A failed build may print nothing, and then
 *   its exit code or signal is all there is to tell.
 */
const runBuild: RunBuild = async (command, environment) => {
  const child = childProcess.spawn(command.file, command.arguments, {
    cwd: command.cwd,
    env: environment,
    shell: command.shell,
    stdio: ["inherit", STDERR, STDERR],
  });
  // A process that a signal stopped has no exit code, only the signal. A
  // program or a shell that cannot be started emits an error first, and the
  // wait fails with it.
  const closed: readonly unknown[] = await once(child, "close");
  const [code, signal] = closed;
  return typeof code === "number" ? code : String(signal);
};

export { runBuild };
export type { BuildCommand, BuildExit, RunBuild };
