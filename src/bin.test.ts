import { describe, expect, it, onTestFinished, vi } from "vitest";
import { VERSION } from "./cli/version.js";
import process from "node:process";

vi.setConfig({ testTimeout: 5000 });

const EXIT_ERROR = 2;

// Puts back what a run of the command sets on the process that runs the
// tests, when the test ends.
const restoreProcessAfterTest = (): void => {
  const { argv, exitCode } = process;
  onTestFinished(() => {
    process.argv = argv;
    process.exitCode = exitCode;
  });
};

// Runs the command with these arguments, as a new process would.
const runCommand = async (...words: readonly string[]): Promise<void> => {
  process.argv = ["node", "next-routes-lockfile", ...words];
  vi.resetModules();
  await import("./bin.js");
};

describe("the next-routes-lockfile command", () => {
  it("runs with the arguments of the process and sets its exit code", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await runCommand("--version");

    expect(write).toHaveBeenCalledWith(`${VERSION}\n`);
    expect(process.exitCode).toBe(0);
  });

  it("ends with an error when its output could not be written", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    const full = Object.assign(new Error("no space left on device"), {
      code: "ENOSPC",
    });
    vi.spyOn(process.stdout, "write").mockImplementation(() => {
      process.stdout.emit("error", full);
      return false;
    });
    const errors = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    await runCommand("--version");

    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining("no space left on device"),
    );
    expect(process.exitCode).toBe(EXIT_ERROR);
  });

  it("explains a command line it cannot read on the error stream", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    const errors = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    await runCommand("build");

    expect(errors).toHaveBeenCalledWith(
      "✗ Unknown command `build`. Expected `check` or `update`.\nRun `npx next-routes-lockfile --help` to see how it is used.\n",
    );
    expect(output).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(EXIT_ERROR);
  });
});

describe("the next-routes-lockfile command after an exit code was set", () => {
  it("ends with the code of an error that it found, not with 0", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    vi.spyOn(process.stderr, "write").mockReturnValue(true);
    process.exitCode = 0;
    await runCommand("build");

    expect(process.exitCode).toBe(EXIT_ERROR);
  });

  it("ends with 0 when it found nothing wrong", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    process.exitCode = 1;
    await runCommand("--version");

    expect(process.exitCode).toBe(0);
  });
});

// Makes the process fail to give its folder, as in a folder that the user
// may no longer open.
const refuseFolder = (): void => {
  vi.spyOn(process, "cwd").mockImplementation(() => {
    throw Object.assign(new Error("EACCES: permission denied, uv_cwd"), {
      code: "EACCES",
    });
  });
};

describe("the next-routes-lockfile command in a folder it cannot read", () => {
  it("prints the version all the same", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    refuseFolder();
    const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await runCommand("--version");

    expect(output).toHaveBeenCalledWith(`${VERSION}\n`);
    expect(process.exitCode).toBe(0);
  });

  it("reports a run as JSON, with the exit code of an error", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    refuseFolder();
    const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await runCommand("check", "--json");

    expect(output).toHaveBeenCalledWith(
      expect.stringContaining(
        '"message": "Cannot read the path of the current folder: EACCES: permission denied, uv_cwd."',
      ),
    );
    expect(process.exitCode).toBe(EXIT_ERROR);
  });
});
