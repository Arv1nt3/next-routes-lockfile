import type { ChildProcess } from "node:child_process";
import type { Environment } from "../shared/environment.js";
import childProcess from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import process from "node:process";

type Build = Readonly<Pick<ChildProcess, "pid" | "kill">>;

// Windows has no POSIX process groups. Target only the owned child and
// descendants, using the system executable rather than the build's PATH.
const systemHelper = (root: string | undefined): string | undefined =>
  root === undefined || !path.win32.isAbsolute(root)
    ? undefined
    : path.win32.join(root, "System32", "taskkill.exe");

const stopWindowsTree = async (
  pid: number,
  taskkill: string,
): Promise<boolean> => {
  const stop = childProcess.spawn(taskkill, ["/pid", String(pid), "/t", "/f"], {
    stdio: "ignore",
    windowsHide: true,
  });
  const result: readonly unknown[] = await once(stop, "close");
  return result[0] === 0;
};

/**
 * Stops an interrupted build, including a shell's children, before cleanup.
 * @param child - The process started for the current build.
 * @param windows - Whether to use Windows tree termination.
 * @param environment - The host environment, independent of the build command.
 * @returns A promise that settles once termination has been requested.
 */
const stopBuild = async (
  child: Build,
  windows: boolean,
  environment: Environment = process.env,
): Promise<void> => {
  if (child.pid === undefined) {
    return;
  }
  const helper = systemHelper(environment["SystemRoot"]);
  try {
    if (!windows) {
      process.kill(-child.pid, "SIGKILL");
      return;
    }
    if (helper !== undefined && (await stopWindowsTree(child.pid, helper))) {
      return;
    }
  } catch {
    // The full tree may already be gone when the signal reaches us.
  }
  child.kill();
};

export { stopBuild };
