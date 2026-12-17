import {
  SUPPRESSED,
  SUPPRESSED_MARKER,
  git,
  makeRepository,
} from "./repository.fixtures.ts";
import { checkRepository, listFiles } from "./check-repository.ts";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const EXIT_SUPPRESSED = 1;

describe("the bytes Git lists", () => {
  it("preserves a byte order mark in the first filename", async () => {
    expect.hasAssertions();

    const name = "\uFEFFguard.ts";
    const repository = await makeRepository([{ path: name, text: SUPPRESSED }]);

    await expect(listFiles(repository.root)).resolves.toStrictEqual([name]);
    await expect(checkRepository(repository.root, repository)).resolves.toBe(
      EXIT_SUPPRESSED,
    );
    expect(repository.output()).toContain(SUPPRESSED_MARKER);
  });

  it("refuses an index entry whose bytes cannot be decoded", async () => {
    expect.hasAssertions();

    const repository = await makeRepository([]);
    const blob = await git(
      repository.root,
      ["hash-object", "-w", "--stdin"],
      SUPPRESSED,
    );
    // Git's quoted octal spelling stores a raw byte on every platform.
    await git(
      repository.root,
      ["update-index", "--index-info"],
      `100644 ${blob.trim()}\t"\\377guard.ts"\n`,
    );

    await expect(checkRepository(repository.root, repository)).rejects.toThrow(
      "Git listed a path that is not valid UTF-8. The check cannot identify every file safely. Correct the name in the working tree or index and run `npm run suppressions` again.",
    );
    expect(repository.output()).toBe("");
  });
});
