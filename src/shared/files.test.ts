import { describe, expect, it, vi } from "vitest";
import { isDirectory, readTextIfPresent, toPosix } from "./files.js";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

describe(readTextIfPresent, () => {
  it("reads the text of a file", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    await fs.writeFile(file, "kept\n");

    await expect(readTextIfPresent(file)).resolves.toBe("kept\n");
  });

  it("gives nothing for a file that is not there", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "missing.txt");

    await expect(readTextIfPresent(file)).resolves.toBeUndefined();
  });

  it("fails for a file that is there and cannot be read", async () => {
    expect.hasAssertions();

    // A folder stands in for it: reading one fails on every system.
    const folder = await makeTempDir();

    await expect(readTextIfPresent(folder)).rejects.toThrow("EISDIR");
  });
});

describe(isDirectory, () => {
  it("tells a folder from a file and from nothing", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const file = path.join(directory, "note.txt");
    await fs.writeFile(file, "");

    await expect(isDirectory(directory)).resolves.toBe(true);
    await expect(isDirectory(file)).resolves.toBe(false);
    await expect(isDirectory(path.join(directory, "missing"))).resolves.toBe(
      false,
    );
  });
});

describe(toPosix, () => {
  it("writes the separators of this system as forward slashes", () => {
    expect.hasAssertions();

    expect(toPosix(path.join("apps", "web", "next-routes.lock"))).toBe(
      "apps/web/next-routes.lock",
    );
  });
});
