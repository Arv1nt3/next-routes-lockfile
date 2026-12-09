import { describe, expect, it, vi } from "vitest";
import {
  isDirectory,
  readTextIfPresent,
  toPosix,
  writeFileAtomically,
} from "./files.js";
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

describe(writeFileAtomically, () => {
  it("replaces a file and leaves nothing else beside it", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const file = path.join(directory, "note.txt");
    await fs.writeFile(file, "old\n");
    await writeFileAtomically(file, "new\n");

    await expect(fs.readFile(file, "utf8")).resolves.toBe("new\n");
    await expect(fs.readdir(directory)).resolves.toStrictEqual(["note.txt"]);
  });

  it("leaves what was there when the new file cannot take its place", async () => {
    expect.hasAssertions();

    // A folder with a file in it stands in for a file that cannot be
    // replaced: no system renames a file over it.
    const directory = await makeTempDir();
    const folder = path.join(directory, "note.txt");
    await fs.mkdir(folder);
    await fs.writeFile(path.join(folder, "kept.txt"), "kept\n");

    await expect(writeFileAtomically(folder, "new\n")).rejects.toThrow(
      /^E[A-Z]+:/u,
    );
    await expect(fs.readdir(directory)).resolves.toStrictEqual(["note.txt"]);
    await expect(fs.readdir(folder)).resolves.toStrictEqual(["kept.txt"]);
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
