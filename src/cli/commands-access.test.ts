import { check, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import { makeTargetWithFolder, targetIn } from "./commands.fixtures.js";
import { PRICING } from "../report/report.fixtures.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordingOf } from "../build/project.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const READ_DETAIL =
  "Check that it is a file that this command may read, then run this again.";
const NOT_A_FILE = "Cannot read next-routes.lock: it is not a file.";
const WRITE_DETAIL =
  "Check that this command may write the file and the folder it is in, then run this again.";

describe("check of a lockfile it cannot open", () => {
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
