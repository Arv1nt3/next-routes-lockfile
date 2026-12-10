import { describe, expect, it, vi } from "vitest";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { installNext } from "./project.fixtures.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { planBuild } from "./plan-build.js";

vi.setConfig({ testTimeout: 5000 });

const CWD = path.resolve("work");
// The longest path of a folder that Windows starts a program in, and one
// character more.
const LONGEST = 258;
const TOO_LONG = 259;
// A separator and one character: the least that names a folder below.
const SHORTEST_TAIL = 2;

// Creates, below a new temporary folder, the folder of an app with Next.js
// installed whose path has `length` characters. Only the part below the
// temporary folder is made up, so nothing is written outside it.
const appAtLength = async (length: number): Promise<string> => {
  const owned = await makeTempDir();
  const room = length - owned.length;
  assert.ok(
    room >= SHORTEST_TAIL,
    `The temporary folder ${owned} leaves no room for a folder whose path has ${String(length)} characters: point TEMP to a folder with a shorter path.`,
  );
  const projectDir = `${owned}${path.sep}${"a".repeat(room - path.sep.length)}`;
  await fs.mkdir(projectDir);
  await installNext(projectDir, '{"version":"16.3.5"}');
  return projectDir;
};

describe("planBuild for an app in a folder with a long path", () => {
  it("refuses to start next build where Windows cannot start it", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG);

    await expect(
      planBuild({ command: [], cwd: CWD, platform: "win32", projectDir }),
    ).resolves.toStrictEqual({
      failure: {
        detail:
          "Move the app to a folder with a shorter path, or give a build command after `--` that builds it from the current folder, such as `npx next build` followed by the path of the app.",
        headline: `Windows cannot start a program in ${projectDir}: the path of the folder has 259 characters, and a program starts only in a folder whose path has 258 at most.`,
      },
      ok: false,
    });
  });

  it("plans next build in a folder whose path Windows still takes", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(LONGEST);

    await expect(
      planBuild({ command: [], cwd: CWD, platform: "win32", projectDir }),
    ).resolves.toMatchObject({
      ok: true,
      value: { command: { cwd: projectDir } },
    });
  });

  it("plans next build in that folder on other systems", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG);

    await expect(
      planBuild({ command: [], cwd: CWD, platform: "linux", projectDir }),
    ).resolves.toMatchObject({
      ok: true,
      value: { command: { cwd: projectDir } },
    });
  });

  it("plans a build command of the user in the current folder", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG);
    const subject = {
      command: ["npm", "run", "build"],
      cwd: CWD,
      platform: "win32",
      projectDir,
    };

    await expect(planBuild(subject)).resolves.toMatchObject({
      ok: true,
      value: { command: { cwd: CWD } },
    });
  });
});
