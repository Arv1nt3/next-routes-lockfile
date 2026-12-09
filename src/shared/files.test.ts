import { describe, expect, it, vi } from "vitest";
import {
  isDirectory,
  readTextIfPresent,
  sizeIfPresent,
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

describe(sizeIfPresent, () => {
  // "kept\n" in UTF-8.
  const KEPT_SIZE = 5;

  it("gives the size of a file in bytes", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    await fs.writeFile(file, "kept\n");

    await expect(sizeIfPresent(file)).resolves.toBe(KEPT_SIZE);
  });

  it("gives 0 for a file that is not there", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "missing.txt");

    await expect(sizeIfPresent(file)).resolves.toBe(0);
  });

  it("fails for a path that cannot be looked at", async () => {
    expect.hasAssertions();

    // No system takes a NUL character in a path.
    await expect(sizeIfPresent("note\0.txt")).rejects.toMatchObject({
      code: "ERR_INVALID_ARG_VALUE",
    });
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

  it("takes a path below a file for no folder", async () => {
    expect.hasAssertions();

    // Windows says that such a path leads to nothing, other systems that the
    // file is not a folder.
    const looked = vi
      .spyOn(fs, "stat")
      .mockRejectedValueOnce(
        Object.assign(new Error("no"), { code: "ENOTDIR" }),
      );

    await expect(isDirectory("note.txt/app")).resolves.toBe(false);

    looked.mockRestore();
  });

  it("says why it cannot look at a path", async () => {
    expect.hasAssertions();

    const denied = Object.assign(new Error("EACCES: permission denied"), {
      code: "EACCES",
    });
    const looked = vi.spyOn(fs, "stat").mockRejectedValueOnce(denied);

    await expect(isDirectory("locked/app")).rejects.toBe(denied);

    looked.mockRestore();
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
