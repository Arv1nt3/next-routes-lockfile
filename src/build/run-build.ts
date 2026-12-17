import type { Environment } from "../shared/environment.js";
import childProcess from "node:child_process";
import { once } from "node:events";
import process from "node:process";
import { stopBuild } from "./interrupt.js";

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

const exitOf = ([code, signal]: readonly unknown[]): BuildExit =>
  typeof code === "number" ? code : String(signal);

interface Interruption {
  readonly signal: () => string;
  readonly close: () => Promise<void>;
}

const listen = (stop: () => Promise<void>): Interruption => {
  let interrupted = "";
  let stopped = Promise.resolve();
  const interrupt = (signal: string): void => {
    if (interrupted === "") {
      interrupted = signal;
      stopped = stop();
    }
  };
  process.on("SIGINT", interrupt).on("SIGTERM", interrupt);
  return {
    close: async (): Promise<void> => {
      process.off("SIGINT", interrupt).off("SIGTERM", interrupt);
      await stopped;
    },
    signal: (): string => interrupted,
  };
};

/**
 * Creates the build runner for the current system.
 * @param platform - The system running the CLI.
 * @returns A runner that reports the exit code or signal and shows build output.
 */
const runnerFor = (platform: string): RunBuild => {
  const windows = platform === "win32";
  return async (command, environment) => {
    const child = childProcess.spawn(command.file, command.arguments, {
      cwd: command.cwd,
      detached: !windows,
      env: environment,
      shell: command.shell,
      stdio: ["inherit", STDERR, STDERR],
      windowsHide: true,
    });
    // A process that a signal stopped has no exit code, only the signal. A
    // program or a shell that cannot be started emits an error first, and the
    // wait fails with it.
    const interruption = listen(async () => {
      await stopBuild(child, windows);
    });
    try {
      const exit = exitOf(await once(child, "close"));
      // A command can exit while a worker still owns the scratch path.
      // On POSIX the group survives its leader, so close the group before
      // trusting the recording or releasing the directory.
      if (!windows && interruption.signal() === "") {
        await stopBuild(child, false);
      }
      return interruption.signal() || exit;
    } finally {
      await interruption.close();
    }
  };
};

const runBuild: RunBuild = runnerFor(process.platform);

export { runBuild, runnerFor };
export type { BuildCommand, BuildExit, RunBuild };
