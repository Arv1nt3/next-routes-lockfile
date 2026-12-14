import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTempDir } from "./temp-dir.fixtures.js";
import path from "node:path";
import { writeFileAtomically } from "./files.js";

vi.setConfig({ testTimeout: 5000 });

const ONE_NAME = 1;
const ONCE = 1;

const oldFiles = async (): Promise<string> => {
  const directory = await fs.realpath(await makeTempDir());
  const file = path.join(directory, "note.txt");
  await fs.writeFile(file, "old\n");
  await fs.writeFile(path.join(directory, "other.txt"), "untouched\n");

  await expect(fs.stat(file)).resolves.toMatchObject({ nlink: ONE_NAME });

  return directory;
};

const keptFiles = async (directory: string): Promise<void> => {
  const names = await fs.readdir(directory);

  await expect(
    fs.readFile(path.join(directory, "note.txt"), "utf8"),
  ).resolves.toBe("old\n");
  await expect(
    fs.readFile(path.join(directory, "other.txt"), "utf8"),
  ).resolves.toBe("untouched\n");
  expect(names.toSorted()).toStrictEqual(["note.txt", "other.txt"]);
};

describe("writeFileAtomically when the replacement fails", () => {
  it.each(["EACCES", "EEXIST"])(
    "removes only its own finished temporary file after rename returns %s",
    async (code) => {
      expect.hasAssertions();

      const directory = await oldFiles();
      const file = path.join(directory, "note.txt");
      const refusal = Object.assign(new Error(code), { code });
      const rename = vi
        .spyOn(fs, "rename")
        .mockImplementationOnce(async (from: unknown, to: unknown) => {
          expect(String(from)).toMatch(/[/\\]\.next-routes-lockfile-.+\.tmp$/u);
          expect(path.dirname(String(from))).toBe(directory);
          expect(to).toBe(file);
          await expect(fs.readFile(String(from), "utf8")).resolves.toBe(
            "new\n",
          );
          await expect(fs.readFile(String(to), "utf8")).resolves.toBe("old\n");

          throw refusal;
        });
      try {
        await expect(writeFileAtomically(file, "new\n")).rejects.toBe(refusal);
        expect(rename).toHaveBeenCalledTimes(ONCE);

        await keptFiles(directory);
      } finally {
        rename.mockRestore();
      }
    },
  );
});

describe("writeFileAtomically before and after the exclusive open", () => {
  it("does not remove a path that it could not open", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    const refusal = Object.assign(new Error("EACCES"), { code: "EACCES" });
    vi.spyOn(fs, "open").mockRejectedValueOnce(refusal);
    const remove = vi.spyOn(fs, "rm");
    try {
      await expect(writeFileAtomically(file, "new\n")).rejects.toBe(refusal);
      expect(remove).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("retains the original reason when removal fails too", async () => {
    expect.hasAssertions();

    const file = path.join(await makeTempDir(), "note.txt");
    const refusal = new Error("rename failed");
    vi.spyOn(fs, "rename").mockRejectedValueOnce(refusal);
    const remove = vi.spyOn(fs, "rm").mockRejectedValueOnce(new Error("busy"));
    try {
      await expect(writeFileAtomically(file, "new\n")).rejects.toBe(refusal);
      expect(remove).toHaveBeenCalledTimes(ONCE);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
