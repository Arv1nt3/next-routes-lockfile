import { CLEAN, makeRepository } from "./repository.fixtures.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import process from "node:process";

vi.setConfig({ testTimeout: 20_000 });

describe("the suppression check", () => {
  it("checks the repository it is run in and sets the exit code", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([{ path: "a.ts", text: CLEAN }]);
    const { exitCode } = process;
    onTestFinished(() => {
      process.exitCode = exitCode;
    });
    vi.spyOn(process, "cwd").mockReturnValue(repository.root);
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await import("./check-suppressions.ts");

    expect(write).toHaveBeenCalledWith(
      "No suppression comments and no skipped tests in 1 files.\n",
    );
    expect(process.exitCode).toBe(0);
  });
});
