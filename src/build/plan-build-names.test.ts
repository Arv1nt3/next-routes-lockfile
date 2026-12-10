import { describe, expect, it, vi } from "vitest";
import { installNext, rerun } from "./project.fixtures.js";
import fs from "node:fs/promises";
import { locateNext } from "./next-install.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { planBuild } from "./plan-build.js";
import { quoted } from "../shared/quoted.js";

vi.setConfig({ testTimeout: 5000 });

const CWD = path.resolve("work");
// A zero-width space: a folder whose name holds one looks like a folder
// whose name does not.
const HIDDEN = "\u{200B}";
const BACKSLASH = "\\";
const SHOWN = `${BACKSLASH}u200b`;

// The path of a folder, below a new temporary folder, whose name holds a
// character that does not show.
const hiddenFolder = async (): Promise<string> =>
  path.join(await makeTempDir(), `app${HIDDEN}`);

// The app to build with `next build`.
const subjectOf = (projectDir: string): Parameters<typeof planBuild>[0] => ({
  command: [],
  cwd: CWD,
  platform: "linux",
  projectDir,
  rerun,
});

// The headline of a failed plan, which must hold the escape and not the
// character itself.
const headlineOf = async (projectDir: string): Promise<string> => {
  const attempt = await planBuild(subjectOf(projectDir));
  const headline = attempt.ok ? "" : attempt.failure.headline;

  expect(headline).not.toContain(HIDDEN);
  expect(headline).toContain(SHOWN);

  return headline;
};

describe("planBuild for a folder whose name holds a character that does not show", () => {
  it("names a folder that is not there with the character escaped", async () => {
    expect.hasAssertions();

    const projectDir = await hiddenFolder();

    await expect(headlineOf(projectDir)).resolves.toBe(
      `${quoted(projectDir)} is not a folder.`,
    );
  });

  it("names a folder without Next.js with the character escaped", async () => {
    expect.hasAssertions();

    const projectDir = await hiddenFolder();
    await fs.mkdir(projectDir);

    await expect(headlineOf(projectDir)).resolves.toBe(
      `Next.js is not installed in ${quoted(projectDir)}.`,
    );
  });

  it("names a folder it cannot look at, and the reason, with the characters escaped", async () => {
    expect.hasAssertions();

    const projectDir = await hiddenFolder();
    const reason = `EACCES: permission denied, stat '${projectDir}'`;
    const looked = vi
      .spyOn(fs, "stat")
      .mockRejectedValueOnce(
        Object.assign(new Error(reason), { code: "EACCES" }),
      );

    await expect(headlineOf(projectDir)).resolves.toBe(
      `Cannot look at the folder ${quoted(projectDir)}: ${quoted(reason)}.`,
    );

    looked.mockRestore();
  });
});

describe("locateNext in a folder whose name holds a character that does not show", () => {
  it("names the folder and the reason with the character escaped", async () => {
    expect.hasAssertions();

    const projectDir = await hiddenFolder();
    await fs.mkdir(projectDir);
    const packageDir = await installNext(projectDir, '{"name":"next"}');
    const reason = `${path.join(packageDir, "package.json")} names no version that can be read`;

    await expect(locateNext(projectDir)).rejects.toThrow(
      `Cannot read the Next.js that ${quoted(projectDir)} uses: ${quoted(reason)}.`,
    );
  });
});
