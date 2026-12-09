import { describe, expect, it, vi } from "vitest";
import { runNode } from "./harness.ts";

vi.setConfig({ testTimeout: 60_000 });

// Run from the root of the repository, where the name of the package leads
// to the built files, as it does in a project that installed it.
const PRINT_EXPORTS =
  'process.stdout.write(Object.keys(require("next-routes-lockfile")).sort().join(" "))';
const PRINT_ADAPTER =
  'import("next-routes-lockfile/adapter").then((adapter) => process.stdout.write(adapter.default.name))';
// A project that types its config and its adapter with the types of the
// Next.js it has installed, as `fixtures/typescript` does.
const TYPE_CHECK = [
  "node_modules/typescript/bin/tsc",
  "--project",
  "fixtures/typescript",
];

describe("the built package", () => {
  it("can be loaded with require, as a CommonJS next.config does", async () => {
    expect.hasAssertions();

    const run = await runNode(["--eval", PRINT_EXPORTS]);

    expect(run.stdout).toBe(
      "diffRoutes parseLockfile serializeLockfile withRoutesLockfile",
    );
    expect(run.code).toBe(0);
  });

  it("has the adapter as the default export of its adapter entry", async () => {
    expect.hasAssertions();

    const run = await runNode(["--eval", PRINT_ADAPTER]);

    expect(run.stdout).toBe("next-routes-lockfile");
    expect(run.code).toBe(0);
  });

  it("has types that the types of Next.js accept", async () => {
    expect.hasAssertions();

    const run = await runNode(TYPE_CHECK);

    expect(run.stdout).toBe("");
    expect(run.code).toBe(0);
  });
});
