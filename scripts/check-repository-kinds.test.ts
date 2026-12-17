import { CLEAN, git, makeRepository } from "./repository.fixtures.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { checkRepository } from "./check-repository.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 20_000 });

// Why the check refuses what is no file.
const NOT_A_FILE = { message: "It is not a file." };

// Counts the reads of files that the running test starts.
const countReads = (): (() => number) => {
  const read = vi.spyOn(fs, "readFile");
  onTestFinished(() => {
    read.mockRestore();
  });
  return () => read.mock.calls.length;
};

// Puts a folder in the place of a file of the repository, after Git was told
// of the file.
const putFolderAt = async (root: string, file: string): Promise<void> => {
  await git(root, ["add", file]);
  const target = path.join(root, file);
  await fs.rm(target);
  await fs.mkdir(target);
};

// Makes the next look at a path say what lstat says of a named pipe: neither
// a file, a folder nor a link.
const lookLikePipe = async (file: string): Promise<void> => {
  const stats = await fs.lstat(file);
  vi.spyOn(stats, "isFile").mockReturnValue(false);
  vi.spyOn(stats, "isFIFO").mockReturnValue(true);
  const look = vi.spyOn(fs, "lstat").mockResolvedValueOnce(stats);
  onTestFinished(() => {
    look.mockRestore();
  });
};

// A named pipe or a device that Git lists blocks a read until something
// writes to it, so the check must refuse it from what lstat says, before it
// opens anything.
describe("what checkRepository refuses unopened", () => {
  it("is a folder in the place of a file that Git lists", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/odd.ts", text: CLEAN },
    ]);
    await putFolderAt(repository.root, "src/odd.ts");
    const reads = countReads();

    const refused = checkRepository(repository.root, repository);

    await expect(refused).rejects.toThrow(
      "Could not read src/odd.ts to check it.",
    );
    await expect(refused).rejects.toMatchObject({ cause: NOT_A_FILE });
    expect(reads()).toBe(0);
    expect(repository.output()).toBe("");
  });

  it("is a named pipe in the place of a file that Git lists", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/pipe.ts", text: CLEAN },
    ]);
    await lookLikePipe(path.join(repository.root, "src/pipe.ts"));
    const reads = countReads();

    await expect(
      checkRepository(repository.root, repository),
    ).rejects.toMatchObject({
      cause: NOT_A_FILE,
      message: "Could not read src/pipe.ts to check it.",
    });
    expect(reads()).toBe(0);
  });
});
