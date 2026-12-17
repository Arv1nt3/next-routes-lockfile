import { describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import childProcess from "node:child_process";
import process from "node:process";
import { stopBuild } from "./interrupt.js";

vi.setConfig({ testTimeout: 5000 });

const PID = 12_345;
const FAILED = 1;
const ONCE = 1;
const ROOT = String.raw`C:\Windows`;

const childOf = (
  pid?: number,
): Readonly<{ kill: () => boolean; pid: number | undefined }> => ({
  kill: vi.fn<() => boolean>().mockReturnValue(true),
  pid,
});

const stopping = (code: number): MockInstance<typeof childProcess.spawn> => {
  const command = new childProcess.ChildProcess();
  return vi.spyOn(childProcess, "spawn").mockImplementation(() => {
    queueMicrotask(() => {
      command.emit("close", code);
    });
    return command;
  });
};

describe(stopBuild, () => {
  it("uses the child's POSIX group and does not start a helper", async () => {
    expect.hasAssertions();

    vi.restoreAllMocks();

    const child = childOf(PID);
    const signal = vi.spyOn(process, "kill").mockReturnValue(true);
    const command = stopping(0);
    await stopBuild(child, false);

    expect(signal).toHaveBeenCalledExactlyOnceWith(-PID, "SIGKILL");
    expect(command).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
  });

  it("leaves an unstarted process alone", async () => {
    expect.hasAssertions();

    vi.restoreAllMocks();

    const child = childOf();
    const signal = vi.spyOn(process, "kill").mockReturnValue(true);
    const command = stopping(0);
    await stopBuild(child, false);

    expect(signal).not.toHaveBeenCalled();
    expect(command).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
  });

  it("asks the direct child to stop when the group is gone", async () => {
    expect.hasAssertions();

    vi.restoreAllMocks();

    const child = childOf(PID);
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw new Error("gone");
    });
    stopping(0);
    await stopBuild(child, false);

    expect(child.kill).toHaveBeenCalledTimes(ONCE);
  });
});

// Changing the real SystemRoot can break unrelated Windows APIs,
// including the random source used by the coverage writer.
describe("stopping an owned Windows build", () => {
  it("terminates the selected tree through the hidden system helper", async () => {
    expect.hasAssertions();

    vi.restoreAllMocks();

    const signal = vi.spyOn(process, "kill").mockReturnValue(true);
    const child = childOf(PID);
    const command = stopping(0);
    await stopBuild(child, true, { SystemRoot: ROOT });

    expect(command).toHaveBeenCalledExactlyOnceWith(
      String.raw`C:\Windows\System32\taskkill.exe`,
      ["/pid", String(PID), "/t", "/f"],
      { stdio: "ignore", windowsHide: true },
    );
    expect(signal).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
  });

  it("falls back to the direct child if tree termination fails", async () => {
    expect.hasAssertions();

    vi.restoreAllMocks();

    const child = childOf(PID);
    stopping(FAILED);
    vi.spyOn(process, "kill").mockReturnValue(true);
    await stopBuild(child, true, { SystemRoot: ROOT });

    expect(child.kill).toHaveBeenCalledTimes(ONCE);
  });

  it.each([undefined, ".", "relative"])(
    "avoids a PATH lookup for a Windows directory of %s",
    async (missing) => {
      expect.hasAssertions();

      vi.restoreAllMocks();

      const command = stopping(0);
      vi.spyOn(process, "kill").mockReturnValue(true);
      const child = childOf(PID);
      await stopBuild(child, true, { SystemRoot: missing });

      expect(command).not.toHaveBeenCalled();
      expect(child.kill).toHaveBeenCalledTimes(ONCE);
    },
  );
});
