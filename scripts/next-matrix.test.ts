import { describe, expect, it, onTestFinished, vi } from "vitest";
import process from "node:process";

vi.setConfig({ testTimeout: 5000 });

const EXIT_INCOMPLETE = 1;
const EXIT_USAGE = 2;

/** What the script printed on each stream. */
interface Printed {
  readonly errors: string;
  readonly output: string;
}

const textOf = (calls: readonly (readonly unknown[])[]): string =>
  calls.map((call) => String(call[0])).join("");

// Runs the script as `node scripts/next-matrix.ts <words>` would.
const runMatrix = async (words: readonly string[]): Promise<Printed> => {
  const { argv, exitCode } = process;
  onTestFinished(() => {
    process.argv = argv;
    process.exitCode = exitCode;
  });
  process.argv = ["node", "next-matrix.ts", ...words];
  const output = vi.spyOn(process.stdout, "write").mockReturnValue(true);
  const errors = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  // Each test runs the module from its start.
  vi.resetModules();
  await import("./next-matrix.ts");
  return {
    errors: textOf(errors.mock.calls),
    output: textOf(output.mock.calls),
  };
};

describe("the matrix of Next.js versions", () => {
  it("reads the mode and the versions from the command line and sets the exit code", async () => {
    expect.hasAssertions();

    const printed = await runMatrix(["all", "16.2.0", "16.3.0-rc.1"]);

    expect(printed).toStrictEqual({
      errors: "",
      output: '["16.2.0","canary"]\n',
    });
    expect(process.exitCode).toBe(0);
  });

  it("fails the run for a mode it does not know", async () => {
    expect.hasAssertions();

    const printed = await runMatrix(["every", "16.2.0"]);

    expect(printed.errors).toContain('"every" is not a mode.');
    expect(printed.output).toBe("");
    expect(process.exitCode).toBe(EXIT_USAGE);
  });

  it("fails the run for a list of versions that is not complete", async () => {
    expect.hasAssertions();

    const printed = await runMatrix(["all", "16.3.0"]);

    expect(printed.errors).toContain("do not include 16.2.0");
    expect(printed.output).toBe("");
    expect(process.exitCode).toBe(EXIT_INCOMPLETE);
  });
});
