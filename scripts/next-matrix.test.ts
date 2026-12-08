import { describe, expect, it, onTestFinished, vi } from "vitest";
import process from "node:process";

vi.setConfig({ testTimeout: 5000 });

describe("the matrix of Next.js versions", () => {
  it("reads the mode and the versions from the command line and sets the exit code", async () => {
    expect.hasAssertions();

    const { argv, exitCode } = process;
    onTestFinished(() => {
      process.argv = argv;
      process.exitCode = exitCode;
    });
    process.argv = ["node", "next-matrix.ts", "all", "16.2.0", "16.3.0-rc.1"];
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await import("./next-matrix.ts");

    expect(write).toHaveBeenCalledWith('["16.2.0","canary"]\n');
    expect(process.exitCode).toBe(0);
  });
});
