import { describe, expect, it, vi } from "vitest";
import { failed, succeeded } from "./attempt.js";
import type { Attempt } from "./attempt.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import os from "node:os";
import path from "node:path";
import { withScratchDir } from "./scratch-dir.js";

vi.setConfig({ testTimeout: 5000 });

// What a step that leaves a file in its folder gave, and the folder.
interface Used {
  readonly attempt: Attempt<string>;
  readonly directory: string;
}

// Runs a step that leaves a file in its folder and gives back that folder.
const useFolder = async (): Promise<Used> => {
  let seen = "";
  const attempt = await withScratchDir(async (directory) => {
    seen = directory;
    await fs.writeFile(path.join(directory, "routes.lock"), "");
    return succeeded(directory);
  });
  return { attempt, directory: seen };
};

// What a step that did not work says first; a step that worked says nothing.
const headlineOf = (attempt: Attempt<unknown>): string =>
  attempt.ok ? "" : attempt.failure.headline;

describe(withScratchDir, () => {
  it("gives the step a new folder in the temporary folder of the system", async () => {
    expect.hasAssertions();

    let seen = "";
    const attempt = await withScratchDir(async (directory) => {
      seen = directory;
      const stats = await fs.stat(directory);
      return succeeded(stats.isDirectory());
    });

    expect(attempt).toStrictEqual({ ok: true, value: true });
    // TEMP may be written with forward slashes, which a path built from it
    // no longer has on Windows.
    expect(path.dirname(seen)).toBe(path.resolve(os.tmpdir()));
    expect(path.basename(seen)).toMatch(/^next-routes-lockfile-.+$/u);
  });

  it("gives back a step that did not work as it is", async () => {
    expect.hasAssertions();

    const attempt = await withScratchDir(async () => {
      await Promise.resolve();
      return failed("The build failed.", "Fix the build.");
    });

    expect(attempt).toStrictEqual(
      failed("The build failed.", "Fix the build."),
    );
  });
});

describe("withScratchDir with a relative temporary root", () => {
  it("uses an absolute path that a build in another folder can open", async () => {
    expect.hasAssertions();

    const relative = vi.spyOn(os, "tmpdir").mockReturnValue(".");
    try {
      const { directory } = await useFolder();

      expect(path.isAbsolute(directory)).toBe(true);
      expect(path.dirname(directory)).toBe(path.resolve("."));
      await expect(fs.stat(directory)).rejects.toThrow("ENOENT");
    } finally {
      relative.mockRestore();
    }
  });
});

describe("withScratchDir when the step is over", () => {
  it("removes the folder and what the step left in it", async () => {
    expect.hasAssertions();

    const { directory } = await useFolder();

    await expect(fs.stat(directory)).rejects.toThrow("ENOENT");
  });

  it("removes the folder when the step throws", async () => {
    expect.hasAssertions();

    let seen = "";
    const step = withScratchDir(async (directory) => {
      seen = directory;
      await fs.access(directory);
      throw new Error("spawn failed");
    });

    await expect(step).rejects.toThrow("spawn failed");
    await expect(fs.stat(seen)).rejects.toThrow("ENOENT");
  });

  it("keeps what the step found when the folder cannot be removed", async () => {
    expect.hasAssertions();

    const remove = vi
      .spyOn(fs, "rm")
      .mockRejectedValue(new Error("EBUSY: resource busy or locked"));
    const { attempt, directory } = await useFolder();
    // More than one try: on Windows a scanner may hold a new file for a moment.
    const asked = { force: true, maxRetries: 3, recursive: true };

    expect(attempt).toStrictEqual(succeeded(directory));
    expect(remove).toHaveBeenCalledExactlyOnceWith(directory, asked);

    remove.mockRestore();
    await fs.rm(directory, { recursive: true });
  });
});

describe("withScratchDir without a usable temporary folder", () => {
  it("says where no folder could be created, and how to go on", async () => {
    expect.hasAssertions();

    const missing = path.join(await makeTempDir(), "missing");
    const tmpdir = vi.spyOn(os, "tmpdir").mockReturnValue(missing);
    const step = vi.fn<() => Promise<Attempt<string>>>(async () => {
      await Promise.resolve();
      return succeeded("unreached");
    });
    const attempt = await withScratchDir(step);
    tmpdir.mockRestore();

    expect(step).not.toHaveBeenCalled();
    expect(attempt).toMatchObject({
      failure: {
        detail:
          "The build writes its routes there for this command to read. Point TMPDIR (TEMP on Windows) at a folder that this user can write to, then run this again.",
      },
      ok: false,
    });
    expect(headlineOf(attempt)).toContain(
      `Cannot create a temporary folder in ${missing}: ENOENT`,
    );
    expect(headlineOf(attempt)).toMatch(/[^.]\.$/u);
  });
});

describe("withScratchDir in a temporary folder whose name holds a character that does not show", () => {
  it("names the folder and the reason with the character escaped", async () => {
    expect.hasAssertions();

    const hidden = "\u{200B}";
    const missing = path.join(await makeTempDir(), `missing${hidden}`);
    const tmpdir = vi.spyOn(os, "tmpdir").mockReturnValue(missing);
    const attempt = await withScratchDir(async () => {
      await Promise.resolve();
      return succeeded("unreached");
    });
    tmpdir.mockRestore();

    expect(headlineOf(attempt)).not.toContain(hidden);
    expect(headlineOf(attempt)).toMatch(
      /^Cannot create a temporary folder in ".+\u{5C}u200b": "ENOENT.+\u{5C}u200b.+"\.$/u,
    );
  });
});
