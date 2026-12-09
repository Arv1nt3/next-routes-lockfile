import { check, update } from "./commands.js";
import { describe, expect, it, vi } from "vitest";
import { PRICING } from "../report/report.fixtures.js";
import type { Target } from "./target.js";
import fs from "node:fs/promises";
import { makeTarget } from "./commands.fixtures.js";
import { recordingOf } from "../build/project.fixtures.js";

vi.setConfig({ testTimeout: 5000 });

const PRICING_TEXT = "# next-routes-lockfile format 1\n/pricing static\n";
// An e with an acute accent in Latin-1: a byte that UTF-8 never has alone.
const LATIN1_E_ACUTE = 0xe9;
const NOT_UTF8 =
  "Cannot read next-routes.lock:1: the file is not UTF-8 text, as a lockfile must be; save it as UTF-8.";
const SAVE_AS_UTF8 = "Save it as UTF-8 text without NUL characters";

// A lockfile that an editor saved in Latin-1, with a route named `/café`.
const makeLatin1Target = async (): Promise<Target> => {
  const target = await makeTarget();
  const text = new TextEncoder().encode(`${PRICING_TEXT}/caf`);
  await fs.writeFile(target.file, Uint8Array.of(...text, LATIN1_E_ACUTE));
  return target;
};

describe("check of a lockfile that is not UTF-8", () => {
  it("says so and offers no command that writes over it", async () => {
    expect.hasAssertions();

    const target = await makeLatin1Target();
    const report = await check(target, recordingOf([PRICING]));

    expect(report).toMatchObject({
      accept: undefined,
      headline: NOT_UTF8,
      status: "error",
    });
    expect(report.detail).toContain(SAVE_AS_UTF8);
  });
});

describe("update of a lockfile that is not UTF-8", () => {
  it("leaves the file as it is", async () => {
    expect.hasAssertions();

    const target = await makeLatin1Target();
    const before = await fs.readFile(target.file);
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({ headline: NOT_UTF8, status: "error" });
    await expect(fs.readFile(target.file)).resolves.toStrictEqual(before);
  });

  it("writes again a UTF-8 file that holds the replacement character", async () => {
    expect.hasAssertions();

    // Git names a side of a conflict after its branch, whatever it holds.
    const target = await makeTarget(
      `${PRICING_TEXT}<<<<<<< fix-�\n/blog static\n=======\n>>>>>>> main\n`,
    );
    const report = await update(target, recordingOf([PRICING]));

    expect(report).toMatchObject({
      headline:
        "Wrote next-routes.lock again (1 route), because its line 3 could not be read. Commit it.",
      status: "ok",
    });
    await expect(fs.readFile(target.file, "utf8")).resolves.toBe(PRICING_TEXT);
  });
});
