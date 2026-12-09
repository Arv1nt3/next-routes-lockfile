import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";
import { writeFileAtomically } from "./files.js";

vi.setConfig({ testTimeout: 5000 });

// Read and write for the owner alone, which no new file gets by default.
const OWNER_ONLY = 0o600;
const TWO_NAMES = 2;

// A file in a folder of its own, holding "old\n".
const makeOldFile = async (): Promise<string> => {
  const file = path.join(await makeTempDir(), "note.txt");
  await fs.writeFile(file, "old\n");
  return file;
};

describe(writeFileAtomically, () => {
  it("replaces a file and leaves nothing else beside it", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    await writeFileAtomically(file, "new\n");

    await expect(fs.readFile(file, "utf8")).resolves.toBe("new\n");
    await expect(fs.readdir(path.dirname(file))).resolves.toStrictEqual([
      "note.txt",
    ]);
  });

  it("puts a new file in the place of the old one", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    const before = await fs.stat(file, { bigint: true });
    await writeFileAtomically(file, "new\n");
    const after = await fs.stat(file, { bigint: true });

    expect(after.ino).not.toBe(before.ino);
  });

  it("writes a file that is not there yet", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    const changed = vi.spyOn(fs, "chmod");
    await writeFileAtomically(file, "new\n");
    const calls = [...changed.mock.calls];
    changed.mockRestore();

    await expect(fs.readFile(file, "utf8")).resolves.toBe("new\n");
    expect(calls).toStrictEqual([]);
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

describe("writeFileAtomically and what the old file was", () => {
  it("keeps the permissions of the file it replaces", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    await fs.chmod(file, OWNER_ONLY);
    const before = await fs.stat(file);
    const changed = vi.spyOn(fs, "chmod");
    await writeFileAtomically(file, "new\n");
    const calls = [...changed.mock.calls];
    changed.mockRestore();

    expect(calls).toStrictEqual([
      [expect.stringMatching(/note\.txt\.[\da-f-]+\.tmp$/u), before.mode],
    ]);
    await expect(fs.stat(file)).resolves.toMatchObject({ mode: before.mode });
  });

  it("writes every name of a file with hard links", async () => {
    expect.hasAssertions();

    const file = await makeOldFile();
    const other = path.join(path.dirname(file), "other.txt");
    await fs.link(file, other);
    await writeFileAtomically(file, "new\n");

    await expect(fs.readFile(other, "utf8")).resolves.toBe("new\n");
    await expect(fs.stat(file)).resolves.toMatchObject({ nlink: TWO_NAMES });
  });

  it("replaces the file that a symbolic link leads to, and keeps the link", async () => {
    expect.hasAssertions();

    // Windows lets few users make a symbolic link, so the system is told
    // that the path leads to another file, as it says for a link.
    const link = await makeOldFile();
    const real = await makeOldFile();
    const resolved = vi.spyOn(fs, "realpath").mockResolvedValueOnce(real);
    await writeFileAtomically(link, "new\n");
    const calls = [...resolved.mock.calls];
    resolved.mockRestore();

    await expect(fs.readFile(real, "utf8")).resolves.toBe("new\n");
    await expect(fs.readFile(link, "utf8")).resolves.toBe("old\n");
    expect(calls).toStrictEqual([[link]]);
  });
});
