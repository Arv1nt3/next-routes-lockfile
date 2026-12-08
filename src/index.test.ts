import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 5000 });

describe("the package entry point", () => {
  it("exports the config helper and the lockfile functions, and nothing else", async () => {
    expect.hasAssertions();

    const entry: object = await import("./index.js");

    expect(Object.keys(entry).toSorted()).toStrictEqual([
      "diffRoutes",
      "parseLockfile",
      "serializeLockfile",
      "withRoutesLockfile",
    ]);
  });
});
