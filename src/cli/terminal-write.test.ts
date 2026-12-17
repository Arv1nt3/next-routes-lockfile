import { describe, expect, it, vi } from "vitest";
import { restoreProcessAfterTest, saveListeners } from "./terminal.fixtures.js";
import type { StreamName } from "./terminal.fixtures.js";
import { outputOf } from "./terminal.js";
import process from "node:process";

vi.setConfig({ testTimeout: 1000 });

const EXIT_DIFFERENT = 1;
const EXIT_ERROR = 2;
const ONE_LISTENER = 1;

// What was written to each stream of the process, call by call.
type Written = Readonly<Record<StreamName, readonly unknown[]>>;

// Writes to an output of a stream twice, and the stream fails in between
// with an error of this code.
const writeAroundFailure = (
  name: StreamName,
  code: string,
  message: string,
): Written => {
  const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const output = outputOf(name);
  output.write("first");
  process[name].emit("error", Object.assign(new Error(message), { code }));
  output.write("second");
  return { stderr: stderr.mock.calls, stdout: stdout.mock.calls };
};

describe("outputOf writing", () => {
  it("keeps earlier error handlers when removing the one from the test", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    const earlier = vi.fn<() => void>();
    process.stdout.on("error", earlier);
    const before = process.stdout.listeners("error");
    const restore = saveListeners("stdout");
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    outputOf("stdout").write("text");
    restore();

    expect(process.stdout.listeners("error")).toStrictEqual(before);
  });

  it.each<StreamName>(["stderr", "stdout"])(
    "writes to the %s stream of the process",
    (name) => {
      expect.hasAssertions();

      restoreProcessAfterTest();
      const write = vi.spyOn(process[name], "write").mockReturnValue(true);
      outputOf(name).write("text");

      expect(write).toHaveBeenCalledWith("text");
    },
  );

  it("listens to its stream once, however often it writes", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const listeners = process.stdout.listenerCount("error");
    const output = outputOf("stdout");
    output.write("first");
    output.write("second");

    expect(process.stdout.listenerCount("error")).toBe(
      listeners + ONE_LISTENER,
    );
  });
});

describe("outputOf when a write fails", () => {
  it("stops writing quietly when the reader of a pipe has gone", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    process.exitCode = EXIT_DIFFERENT;
    const written = writeAroundFailure("stdout", "EPIPE", "write EPIPE");

    expect(written).toStrictEqual({ stderr: [], stdout: [["first"]] });
    expect(process.exitCode).toBe(EXIT_DIFFERENT);
  });

  it("ends with an error and says why when the output cannot be written", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    process.exitCode = EXIT_DIFFERENT;
    const written = writeAroundFailure(
      "stdout",
      "ENOSPC",
      "ENOSPC: no space left on device, write",
    );

    expect(written).toStrictEqual({
      stderr: [
        [
          "✗ Cannot write the output of next-routes-lockfile: ENOSPC: no space left on device, write. What it printed is incomplete: make room where the output goes, or send it somewhere else, then run this again.\n",
        ],
      ],
      stdout: [["first"]],
    });
    expect(process.exitCode).toBe(EXIT_ERROR);
  });

  it("ends with an error and writes nothing more when the error stream fails", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    const written = writeAroundFailure("stderr", "EIO", "write EIO");

    expect(written).toStrictEqual({ stderr: [["first"]], stdout: [] });
    expect(process.exitCode).toBe(EXIT_ERROR);
  });

  it("ends with an error and no stack when the error stream fails too", () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    writeAroundFailure("stdout", "ENOSPC", "write ENOSPC");
    process.stderr.emit("error", new Error("write ENOSPC"));

    expect(process.exitCode).toBe(EXIT_ERROR);
  });
});
