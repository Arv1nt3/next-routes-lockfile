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
 * Runs a build and tells whether it succeeded. Fails with the error of the
 * system when the build cannot even be started.
 */
type RunBuild = (
  command: BuildCommand,
  environment: Environment,
) => Promise<boolean>;

// What the build prints goes to the standard error stream, so the standard
// output carries nothing but the report and stays readable for other tools.
const STDERR = 2;

/**
 * Runs a build to its end, showing what it prints.
 * @param command - The process to start.
 * @param environment - Its environment variables.
 * @returns Whether the build exited successfully.
 */
const runBuild: RunBuild = async (command, environment) => {
  const child = childProcess.spawn(command.file, command.arguments, {
    cwd: command.cwd,
    env: environment,
    shell: command.shell,
    stdio: ["inherit", STDERR, STDERR],
  });
  // A build that a signal ended has no exit status, which is not a success.
  // A program or a shell that cannot be started emits an error first, and
  // the wait fails with it.
  const closed: readonly unknown[] = await once(child, "close");
  return closed[0] === 0;
};

export { runBuild };
export type { BuildCommand, RunBuild };
