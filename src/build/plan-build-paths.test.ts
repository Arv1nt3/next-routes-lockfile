import { describe, expect, it, vi } from "vitest";
import { installNext, rerun } from "./project.fixtures.js";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { planBuild } from "./plan-build.js";
import { toPosix } from "../shared/files.js";

vi.setConfig({ testTimeout: 5000 });

const CWD = path.resolve("work");
// The longest path of a folder that Windows starts a program in, and one
// character more.
const LONGEST = 258;
const TOO_LONG = 259;
// What the person is told to do, before the command that does it.
const MOVE =
  "Move the app to a folder with a shorter path, or build it from a folder with a shorter path, with a build command that starts the Next.js of the app:";
// A separator and one character: the least that names a folder below.
const SHORTEST_TAIL = 2;

// Creates, below a new temporary folder, the folder of an app with Next.js
// installed whose path has `length` characters, and whose name starts with
// `first`. Only the part below the temporary folder is made up, so nothing
// is written outside it.
const appAtLength = async (length: number, first = "a"): Promise<string> => {
  const owned = await makeTempDir();
  const room = length - owned.length;
  assert.ok(
    room >= SHORTEST_TAIL,
    `The temporary folder ${owned} leaves no room for a folder whose path has ${String(length)} characters: point TEMP to a folder with a shorter path.`,
  );
  const name = first.padEnd(room - path.sep.length, "a");
  const projectDir = `${owned}${path.sep}${name}`;
  await fs.mkdir(projectDir);
  await installNext(projectDir, '{"version":"16.3.5"}');
  return projectDir;
};

// The app to build with `next build`, on a platform.
const subjectOf = (
  projectDir: string,
  platform: string,
): Parameters<typeof planBuild>[0] => ({
  command: [],
  cwd: CWD,
  platform,
  projectDir,
  rerun,
});

describe("planBuild for an app in a folder too long for Windows", () => {
  it("refuses to start next build where Windows cannot start it", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG);
    const app = toPosix(projectDir);
    const next = `${app}/node_modules/next/dist/bin/next`;

    await expect(
      planBuild(subjectOf(projectDir, "win32")),
    ).resolves.toStrictEqual({
      failure: {
        detail: `${MOVE}\n\n    again ${app} node ${next} build ${app}`,
        headline: `Windows cannot start a program in ${projectDir}: the path of the folder has 259 characters, and a program starts only in a folder whose path has 258 at most.`,
      },
      ok: false,
    });
  });

  it("shows that command in a block of its own, which holds a backtick as it is", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG, "`");
    const app = toPosix(projectDir);
    const next = `${app}/node_modules/next/dist/bin/next`;

    await expect(
      planBuild(subjectOf(projectDir, "win32")),
    ).resolves.toMatchObject({
      failure: {
        detail: `${MOVE}\n\n    again ${app} node ${next} build ${app}`,
      },
    });
  });
});

describe("planBuild for an app in a folder with a long path", () => {
  it("plans next build in a folder whose path Windows still takes", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(LONGEST);

    await expect(
      planBuild(subjectOf(projectDir, "win32")),
    ).resolves.toMatchObject({
      ok: true,
      value: { command: { cwd: projectDir } },
    });
  });

  it("plans next build in that folder on other systems", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG);

    await expect(
      planBuild(subjectOf(projectDir, "linux")),
    ).resolves.toMatchObject({
      ok: true,
      value: { command: { cwd: projectDir } },
    });
  });

  it("plans a build command of the user in the current folder", async () => {
    expect.hasAssertions();

    const projectDir = await appAtLength(TOO_LONG);
    const subject = {
      ...subjectOf(projectDir, "win32"),
      command: ["npm", "run", "build"],
    };

    await expect(planBuild(subject)).resolves.toMatchObject({
      ok: true,
      value: { command: { cwd: CWD } },
    });
  });
});
