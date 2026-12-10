import {
  CLEAN,
  SUPPRESSED,
  SUPPRESSED_MARKER,
  git,
  makeFolder,
  makeRepository,
  trackLinkToFolder,
} from "./repository.fixtures.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { checkRepository } from "./check-repository.ts";
import fs from "node:fs/promises";
import { setImmediate as nextTurn } from "node:timers/promises";
import path from "node:path";

vi.setConfig({ testTimeout: 20_000 });

const EXIT_SUPPRESSED = 1;
const ONE_READ = 1;

// As many files as the check reads at once, and more files than that: two
// batches of reads and part of a third.
const READS_AT_ONCE = 32;
const MANY_FILES = 70;

/** What a test learns of the reads of files while a check runs. */
interface Reads {
  /** How many files were read. */
  readonly count: () => number;
  /** The most reads that were under way at one time. */
  readonly most: () => number;
}

// Answers every read with a clean file one turn of the event loop later, so
// that reads started together are under way together, and counts them.
const watchReads = (): Reads => {
  let reading = 0;
  let most = 0;
  const read = vi.spyOn(fs, "readFile").mockImplementation(async () => {
    reading += ONE_READ;
    most = Math.max(most, reading);
    await nextTurn();
    reading -= ONE_READ;
    return CLEAN;
  });
  onTestFinished(() => {
    read.mockRestore();
  });
  return { count: () => read.mock.calls.length, most: () => most };
};

const MANY_PATHS: readonly string[] = Array.from(
  { length: MANY_FILES },
  (_unused, index) => `src/${String(index)}.ts`,
);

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

  it("passes a repository without files, and says that it read none", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([]);

    await expect(checkRepository(repository.root, repository)).resolves.toBe(0);
    expect(repository.output()).toBe(
      "No suppression comments and no skipped tests in 0 files.\n",
    );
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
});

describe("what checkRepository does not pass", () => {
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

    const refused = checkRepository(repository.root, repository);

    await expect(refused).rejects.toThrow(
      "Could not read src/odd.ts to check it.",
    );
    // Node.js says why, which the message keeps.
    await expect(refused).rejects.toMatchObject({ cause: { code: "EISDIR" } });
    expect(repository.output()).toBe("");
  });

  it("names the file also when its read fails with no error", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/a.ts", text: CLEAN },
    ]);
    const read = vi
      .spyOn(fs, "readFile")
      .mockRejectedValueOnce(JSON.parse("null"));
    onTestFinished(() => {
      read.mockRestore();
    });

    await expect(checkRepository(repository.root, repository)).rejects.toThrow(
      "Could not read src/a.ts to check it.",
    );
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

describe("a symbolic link that Git tracks", () => {
  it("is passed over, also when it leads to a folder", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([
      { path: "src/a.ts", text: CLEAN },
    ]);
    await trackLinkToFolder(repository.root, "docs-link", "docs");

    await expect(checkRepository(repository.root, repository)).resolves.toBe(0);
    expect(repository.output()).toBe(
      "No suppression comments and no skipped tests in 1 file.\n",
    );
  });
});

describe("the reads of files that checkRepository starts", () => {
  it("read every file, never more than a few at a time", async () => {
    expect.hasAssertions();

    const repository = await makeRepository(
      MANY_PATHS.map((file) => ({ path: file, text: CLEAN })),
    );
    const reads = watchReads();

    await expect(checkRepository(repository.root, repository)).resolves.toBe(0);
    expect(repository.output()).toBe(
      `No suppression comments and no skipped tests in ${String(MANY_FILES)} files.\n`,
    );
    expect(reads.count()).toBe(MANY_FILES);
    expect(reads.most()).toBeLessThanOrEqual(READS_AT_ONCE);
  });

  it("report what they found in the order Git lists the files", async () => {
    expect.hasAssertions();

    const repository = await makeRepository(
      MANY_PATHS.map((file) => ({ path: file, text: SUPPRESSED })),
    );
    const places = MANY_PATHS.toSorted().map(
      (file) => `  ${file}:1  ${SUPPRESSED_MARKER}`,
    );

    await expect(checkRepository(repository.root, repository)).resolves.toBe(
      EXIT_SUPPRESSED,
    );
    expect(repository.output()).toContain(`\n\n${places.join("\n")}\n\n`);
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
