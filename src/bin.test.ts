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

  it("keeps the exit code of an output that could not be written", async () => {
    expect.hasAssertions();

    restoreProcessAfterTest();
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    process.exitCode = EXIT_ERROR;
    await runCommand("--version");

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
