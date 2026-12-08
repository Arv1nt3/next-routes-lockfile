import { describe, expect, it, vi } from "vitest";
import { VERSION } from "./version.js";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

describe("the version", () => {
  it("is the version of the package", async () => {
    expect.hasAssertions();

    const manifestFile = path.resolve(
      import.meta.dirname,
      "../../package.json",
    );
    const manifest: unknown = JSON.parse(
      await fs.readFile(manifestFile, "utf8"),
    );

    expect(manifest).toMatchObject({ version: VERSION });
  });
});
