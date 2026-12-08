import { describe, expect, it, vi } from "vitest";
import { installNext, makeProject } from "./project.fixtures.js";
import { execPath } from "node:process";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { planBuild } from "./plan-build.js";

vi.setConfig({ testTimeout: 5000 });

const CWD = path.resolve("work");

describe(planBuild, () => {
  it("runs the next script of the app with this Node.js", async () => {
    expect.hasAssertions();

    const projectDir = await makeProject();
    const subject = { command: [], cwd: CWD, projectDir };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      ok: true,
      value: {
        arguments: [
          path.join(projectDir, "node_modules", "next", "dist", "bin", "next"),
          "build",
        ],
        cwd: projectDir,
        file: execPath,
        shell: false,
      },
    });
  });

  it("runs a build command of the user in a shell, where the user is", async () => {
    expect.hasAssertions();

    const subject = {
      command: ["npm", "run", "build"],
      cwd: CWD,
      projectDir: await makeProject(),
    };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      ok: true,
      value: { arguments: [], cwd: CWD, file: "npm run build", shell: true },
    });
  });

  it("lets a build command find Next.js by itself", async () => {
    expect.hasAssertions();

    const subject = {
      command: ["make", "build"],
      cwd: CWD,
      projectDir: await makeTempDir(),
    };

    await expect(planBuild(subject)).resolves.toMatchObject({
      ok: true,
      value: { file: "make build" },
    });
  });
});

describe("planBuild for an app that cannot be built", () => {
  it("rejects a folder that does not exist", async () => {
    expect.hasAssertions();

    const projectDir = path.join(await makeTempDir(), "missing");
    const subject = { command: [], cwd: CWD, projectDir };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      failure: {
        detail: "Give the folder of the Next.js app with `--dir`.",
        headline: `${projectDir} is not a folder.`,
      },
      ok: false,
    });
  });

  it("rejects an app without Next.js", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const subject = { command: [], cwd: CWD, projectDir };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      failure: {
        detail:
          "Install the dependencies of the app first, or give its folder with `--dir`.",
        headline: `Next.js is not installed in ${projectDir}.`,
      },
      ok: false,
    });
  });

  it.each<{ readonly command: readonly string[] }>([
    { command: [] },
    { command: ["npm", "run", "build"] },
  ])(
    "rejects a Next.js that is too old, whatever builds it ($command)",
    async ({ command }) => {
      expect.hasAssertions();

      const projectDir = await makeTempDir();
      await installNext(projectDir, '{"version":"15.5.4"}');

      await expect(
        planBuild({ command, cwd: CWD, projectDir }),
      ).resolves.toStrictEqual({
        failure: {
          detail: "Older versions do not report how their routes render.",
          headline:
            "This app uses Next.js 15.5.4, and next-routes-lockfile needs 16.2.0 or newer.",
        },
        ok: false,
      });
    },
  );
});
