import { describe, expect, it, onTestFinished, vi } from "vitest";
import { VERSION } from "./cli/version.js";
import process from "node:process";

vi.setConfig({ testTimeout: 5000 });

describe("the next-routes-lockfile command", () => {
  it("runs with the arguments of the process and sets its exit code", async () => {
    expect.hasAssertions();

    const { argv, exitCode } = process;
    onTestFinished(() => {
      process.argv = argv;
      process.exitCode = exitCode;
    });
    const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    process.argv = ["node", "next-routes-lockfile", "--version"];
    await import("./bin.js");

    expect(write).toHaveBeenCalledWith(`${VERSION}\n`);
    expect(process.exitCode).toBe(0);
  });
});
