import {
  CLEAN,
  SUPPRESSED,
  git,
  makeFolder,
  makeRepository,
} from "./repository.fixtures.ts";
import { describe, expect, it, vi } from "vitest";
import { checkRepository } from "./check-repository.ts";
import fs from "node:fs/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 20_000 });

const EXIT_SUPPRESSED = 1;

describe(checkRepository, () => {
  it("passes a repository in which nothing opts out", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/a.ts", text: CLEAN },
      { path: "src/b.ts", text: CLEAN },
    ]);

    await expect(checkRepository(repository.root, repository)).resolves.toBe(0);
    expect(repository.output()).toBe(
      "No suppression comments and no skipped tests in 2 files.\n",
    );
  });

  it("fails on a file that is new and on one that is staged", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/new.ts", text: SUPPRESSED },
      { path: "src/staged.ts", text: SUPPRESSED },
    ]);
    await git(repository.root, ["add", "src/staged.ts"]);

    await expect(checkRepository(repository.root, repository)).resolves.toBe(
      EXIT_SUPPRESSED,
    );
    expect(repository.output()).toContain("  src/new.ts:1  ");
    expect(repository.output()).toContain("  src/staged.ts:1  ");
  });
});

describe("the files checkRepository looks at", () => {
  it("leaves out what Git ignores", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: ".gitignore", text: "dist/\n" },
      { path: "dist/a.js", text: SUPPRESSED },
    ]);

    await expect(checkRepository(repository.root, repository)).resolves.toBe(0);
    expect(repository.output()).toContain("in 1 file.");
  });

  it("passes over a file that was deleted and not staged yet", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/gone.ts", text: SUPPRESSED },
    ]);
    await git(repository.root, ["add", "src/gone.ts"]);
    await fs.rm(path.join(repository.root, "src/gone.ts"));

    await expect(checkRepository(repository.root, repository)).resolves.toBe(0);
    expect(repository.output()).toBe(
      "No suppression comments and no skipped tests in 0 files.\n",
    );
  });

  it("fails on a file that is there and cannot be read, instead of passing it", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/odd.ts", text: CLEAN },
    ]);
    await git(repository.root, ["add", "src/odd.ts"]);
    // A folder in the place of the file: reading it fails on every system.
    const odd = path.join(repository.root, "src/odd.ts");
    await fs.rm(odd);
    await fs.mkdir(odd);

    await expect(checkRepository(repository.root, repository)).rejects.toThrow(
      "Could not read src/odd.ts to check it.",
    );
    expect(repository.output()).toBe("");
  });

  it("refuses a folder that Git cannot list, instead of passing it", async () => {
    expect.hasAssertions();

    const folder = await makeFolder();
    const output = { write: vi.fn<(text: string) => void>() };

    const refused = checkRepository(folder, output);

    await expect(refused).rejects.toThrow(
      `Git could not list the files of ${folder}: fatal: not a git repository`,
    );
    // What Git printed ends the message, without its line break.
    await expect(refused).rejects.toThrow(/not a git repository.*\S$/u);
    expect(output.write).not.toHaveBeenCalled();
  });
});

describe("the repositories these tests set up", () => {
  it("stop the test with what Git said when a command of Git fails", async () => {
    expect.hasAssertions();

    const folder = await makeFolder();

    await expect(git(folder, ["add", "missing.ts"])).rejects.toThrow(
      /^git add missing\.ts failed: fatal: /u,
    );
  });
});
