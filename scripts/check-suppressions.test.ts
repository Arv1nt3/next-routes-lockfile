import { CLEAN, SUPPRESSED, makeRepository } from "./repository.fixtures.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import process from "node:process";

vi.setConfig({ testTimeout: 20_000 });

const EXIT_SUPPRESSED = 1;

const textOf = (calls: readonly (readonly unknown[])[]): string =>
  calls.map((call) => String(call[0])).join("");

// Runs the check as `node scripts/check-suppressions.ts` would, in the given
// folder, and gives what it printed.
const runCheckIn = async (folder: string): Promise<string> => {
  const { exitCode } = process;
  onTestFinished(() => {
    process.exitCode = exitCode;
  });
  vi.spyOn(process, "cwd").mockReturnValue(folder);
  const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  // Each test runs the module from its start.
  vi.resetModules();
  await import("./check-suppressions.ts");
  return textOf(write.mock.calls);
};

describe("the suppression check", () => {
  it("checks the repository it is run in and sets the exit code", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([{ path: "a.ts", text: CLEAN }]);

    await expect(runCheckIn(repository.root)).resolves.toBe(
      "No suppression comments and no skipped tests in 1 file.\n",
    );
    expect(process.exitCode).toBe(0);
  });

  it("fails the run when a file switches a check off", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "a.ts", text: SUPPRESSED },
    ]);

    await expect(runCheckIn(repository.root)).resolves.toContain("  a.ts:1  ");
    expect(process.exitCode).toBe(EXIT_SUPPRESSED);
  });
});
