import { onTestFinished } from "vitest";
import { once } from "node:events";
import process from "node:process";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";

const GRACE = 3000;
const WINDOWS: boolean = process.platform === "win32";

const signalGroup = (pid: number, signal: NodeJS.Signals): void => {
  try {
    process.kill(-pid, signal);
  } catch (error) {
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "ESRCH"
    )) {
      throw error;
    }
  }
};

// The CLI needs a chance to end the build process group it started and
// remove its temporary files. A plain Node child may ignore SIGTERM.
const stopGroup = async (
  pid: number,
  closed: Readonly<Promise<boolean>>,
): Promise<void> => {
  signalGroup(pid, "SIGTERM");
  if (!(await Promise.race([closed, wait(GRACE, false, { ref: false })]))) {
    signalGroup(pid, "SIGKILL");
  }
};

const stopTree = async (pid: number, ended: () => boolean): Promise<void> => {
  const task = spawn("taskkill", ["/PID", String(pid), "/T", "/F"], {
    stdio: "ignore",
    windowsHide: true,
  });
  const result: readonly unknown[] = await once(task, "close");
  if (result[0] !== 0 && !ended()) {
    throw new Error(`Could not stop process ${String(pid)} and its children.`);
  }
};

/**
 * Registers cleanup after the fixture's own cleanup hook. Vitest runs
 * these hooks in reverse, so the child exits before the fixture goes.
 * @param pid - The child, also the process group leader on POSIX.
 * @param close - Waits for the child and its output streams.
 */
const watchChild = (pid: number, close: () => Promise<void>): void => {
  let ended = false;
  const closed = async (): Promise<boolean> => {
    await close();
    ended = true;
    // A worker can ignore SIGTERM and close its copy of stdout. A close
    // event for the group leader does not mean the workers exited.
    if (!WINDOWS) {
      signalGroup(pid, "SIGKILL");
    }
    return true;
  };
  const joined = closed();
  onTestFinished(async () => {
    if (!ended) {
      await (WINDOWS ? stopTree(pid, () => ended) : stopGroup(pid, joined));
    }
    await joined;
  });
};

export { WINDOWS, watchChild };
