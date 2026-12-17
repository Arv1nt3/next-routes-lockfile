import { SUPPRESSED, makeRepository } from "./repository.fixtures.ts";
import { describe, expect, it, vi } from "vitest";
import { once } from "node:events";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

vi.setConfig({ testTimeout: 20_000 });

const INCOMPLETE = 1;
const USAGE = 2;

const run = async (
  cwd: string,
  file: string,
  args: readonly string[],
): Promise<{ status: unknown; output: string; errors: string }> => {
  const child = spawn(
    process.execPath,
    [path.join(import.meta.dirname, file), ...args],
    { cwd, windowsHide: true },
  );
  const output = text(child.stdout);
  const errors = text(child.stderr);
  const closed: readonly unknown[] = await once(child, "close");
  return { errors: await errors, output: await output, status: closed[0] };
};

const MATRIX = "next-matrix.ts";

describe("the executable scripts", () => {
  it("propagates matrix errors and writes the selected releases on success", async () => {
    expect.hasAssertions();

    const folder = import.meta.dirname;

    const selected = await run(folder, MATRIX, ["some", "16.2.0"]);
    const incomplete = await run(folder, MATRIX, ["all"]);
    const unknown = await run(folder, MATRIX, ["unknown"]);

    expect(selected).toMatchObject({
      output: '["16.2.0","canary"]\n',
      status: 0,
    });
    expect(incomplete).toMatchObject({ output: "", status: INCOMPLETE });
    expect(incomplete.errors).toContain("not complete");
    expect(unknown).toMatchObject({ output: "", status: USAGE });
    expect(unknown.errors).toContain("not a mode");
  });

  it("scans the actual working folder and fails with the matching line", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "a.ts", text: SUPPRESSED },
    ]);

    const checked = await run(repository.root, "check-suppressions.ts", []);

    expect(checked.status).toBe(INCOMPLETE);
    expect(checked.output).toContain("  a.ts:1  ");
  });
});
