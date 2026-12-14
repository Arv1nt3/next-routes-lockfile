import { check, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import { makeTargetWithFolder, targetIn } from "./commands.fixtures.js";
import { PRICING } from "../report/report.fixtures.js";
import type { Target } from "./target.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordingOf } from "../build/project.fixtures.js";
import { writeLockfile } from "./lockfile-access.js";

vi.setConfig({ testTimeout: 5000 });

const READ_DETAIL =
  "Check that it is a file that this command may read, then run this again.";
const NOT_A_FILE = "Cannot read next-routes.lock: it is not a file.";
const WRITE_DETAIL =
  "Check that this command may write the file and the folder it is in, then run this again.";

describe("check of a lockfile it cannot open", () => {
  it("keeps edits made between the comparison and replacement", async () => {
    expect.hasAssertions();

    const directory = await makeTempDir();
    const target = targetIn(directory);
    await fs.writeFile(target.file, "new edit\n");
    const result = await writeLockfile(target, "built\n", "before\n");

    expect(result?.headline).toContain("the file changed before replacement");
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe("new edit\n");
    await expect(fs.readdir(directory)).resolves.toStrictEqual([
      "next-routes.lock",
    ]);
  });

  it("verifies the file is accessible through its original path after rename", async () => {
    expect.hasAssertions();

    const target = targetIn(await makeTempDir());
    const rename = vi.spyOn(fs, "rename").mockResolvedValueOnce();
    try {
      const initial = undefined;
      const result = await writeLockfile(target, "built\n", initial);

      expect(result?.headline).toContain(
        "reading the file back did not give the new contents",
      );
    } finally {
      rename.mockRestore();
    }
  });

  it("says why when the lockfile is there and cannot be opened", async () => {
    expect.hasAssertions();

    const target = await makeTargetWithFolder();
    const report = await check(target, recordingOf([PRICING]));

    expect(report).toMatchObject({ detail: READ_DETAIL, status: "error" });
    expect(report.headline).toBe(NOT_A_FILE);
  });
});

describe("update of a lockfile it cannot open", () => {
  it("says why when the lockfile is there and cannot be read", async () => {
    expect.hasAssertions();

    const target = await makeTargetWithFolder();
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({ detail: READ_DETAIL, status: "error" });
    expect(report.headline).toBe(NOT_A_FILE);
  });

  it("says why when the lockfile cannot be written", async () => {
    expect.hasAssertions();

    // There is no such folder, so there is nothing to read and nowhere to
    // write.
    const target = targetIn(path.join(await makeTempDir(), "missing"));
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({ detail: WRITE_DETAIL, status: "error" });
    expect(report.headline).toMatch(
      /^Cannot write next-routes\.lock: ENOENT.+\.$/u,
    );
  });
});

describe("update of a lockfile in a folder whose name holds a character that does not show", () => {
  it("says why it cannot write the lockfile with the character escaped", async () => {
    expect.hasAssertions();

    const hidden = "\u{200B}";
    const target = targetIn(path.join(await makeTempDir(), `missing${hidden}`));
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({ detail: WRITE_DETAIL, status: "error" });
    expect(report.headline).not.toContain(hidden);
    expect(report.headline).toMatch(
      /^Cannot write next-routes\.lock: "ENOENT.+\u{5C}u200b.+"\.$/u,
    );
  });
});

// An existing file is resolved in one call. Resolving a dangling link
// starts by reading its target.
const rawNameOf = async (
  operation: "realpath" | "readlink",
  file: string,
): Promise<Buffer<ArrayBuffer>> => {
  const badName = Buffer.from("782dfe", "hex");
  if (operation === "readlink") {
    return badName;
  }
  await fs.writeFile(file, "# next-routes-lockfile format 1\n/old static\n");
  return Buffer.concat([Buffer.from(path.dirname(file) + path.sep), badName]);
};

const aliasOf = async (
  operation: "realpath" | "readlink",
): Promise<{ target: Target; neighbor: string }> => {
  const directory = await makeTempDir();
  const target = targetIn(directory);
  const neighbor = path.join(directory, "x-\uFFFD");
  await fs.writeFile(neighbor, "keep\n");
  const name = await rawNameOf(operation, target.file);
  vi.spyOn(fs, operation).mockResolvedValueOnce(name);
  vi.spyOn(fs, "rename");
  return { neighbor, target };
};

describe("update through a symbolic link whose target is not UTF-8", () => {
  it.each(["readlink", "realpath"] as const)(
    "refuses invalid bytes from %s before touching a different file",
    async (operation) => {
      expect.hasAssertions();

      const { target, neighbor } = await aliasOf(operation);
      try {
        const report = await update(target, recordingOf([PRICING]));

        expect(report).toMatchObject({
          detail: "Use a UTF-8 name for the link target, then run this again.",
          headline:
            "Cannot write next-routes.lock because the target path is not UTF-8.",
          status: "error",
        });
        expect(fs[operation]).toHaveBeenCalledWith(target.file, "buffer");
        expect(fs.rename).not.toHaveBeenCalled();
        await expect(fs.readFile(neighbor, "utf8")).resolves.toBe("keep\n");
      } finally {
        vi.restoreAllMocks();
      }
    },
  );
});
