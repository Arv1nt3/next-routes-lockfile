import { describe, expect, it, vi } from "vitest";
import { execPath, platform } from "node:process";
import { installNext, makeProject, rerun } from "./project.fixtures.js";
import { commandLineOf } from "../shared/shell.js";
import fs from "node:fs/promises";
import { knownFailureOf } from "./next-install.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { planBuild } from "./plan-build.js";

vi.setConfig({ testTimeout: 5000 });

const CWD = path.resolve("work");

// Creates the folder of an app whose Next.js has no failure of its own.
const makeNewerProject = async (): Promise<string> => {
  const projectDir = await makeTempDir();
  await installNext(projectDir, '{"version":"16.3.5"}');
  return projectDir;
};

describe(planBuild, () => {
  it("runs the next script of the app with this Node.js", async () => {
    expect.hasAssertions();

    const projectDir = await makeNewerProject();
    const subject = { command: [], cwd: CWD, platform, projectDir, rerun };
    const command = {
      arguments: [
        path.join(projectDir, "node_modules", "next", "dist", "bin", "next"),
        "build",
      ],
      cwd: projectDir,
      file: execPath,
      shell: false,
      text: "next build",
    };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      ok: true,
      value: { command, knownFailure: undefined },
    });
  });
});

describe("planBuild for a Next.js with a known failure", () => {
  it.each<{ readonly command: readonly string[] }>([
    { command: [] },
    { command: ["npm", "run", "build"] },
  ])(
    "hands the failure on, whatever builds the app ($command)",
    async (run) => {
      expect.hasAssertions();

      const subject = {
        ...run,
        cwd: CWD,
        platform,
        projectDir: await makeProject(),
        rerun,
      };

      await expect(planBuild(subject)).resolves.toMatchObject({
        ok: true,
        value: { knownFailure: knownFailureOf("16.2.0") },
      });
      expect(knownFailureOf("16.2.0")).toContain("Next.js before 16.3.0");
    },
  );
});

describe("planBuild with a build command of the user", () => {
  it("runs it in a shell, where the user is", async () => {
    expect.hasAssertions();

    const subject = {
      command: ["npm", "run", "build"],
      cwd: CWD,
      platform,
      projectDir: await makeNewerProject(),
      rerun,
    };
    const command = {
      arguments: [],
      cwd: CWD,
      file: "npm run build",
      shell: true,
      text: "npm run build",
    };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      ok: true,
      value: { command, knownFailure: undefined },
    });
  });

  it("writes each word of a build command so that the shell hands it on", async () => {
    expect.hasAssertions();

    const command = ["sh", "-c", "cd apps/web && npm run build"];
    const subject = {
      command,
      cwd: CWD,
      platform,
      projectDir: await makeProject(),
      rerun,
    };
    const line = commandLineOf(command, platform);

    expect(line).not.toBe(command.join(" "));
    await expect(planBuild(subject)).resolves.toMatchObject({
      ok: true,
      value: {
        command: { file: line, text: "sh -c 'cd apps/web && npm run build'" },
      },
    });
  });
});

describe("planBuild with a build command and no Next.js in the app", () => {
  it("lets a build command find Next.js by itself", async () => {
    expect.hasAssertions();

    const subject = {
      command: ["make", "build"],
      cwd: CWD,
      platform,
      projectDir: await makeTempDir(),
      rerun,
    };

    await expect(planBuild(subject)).resolves.toMatchObject({
      ok: true,
      value: { command: { file: "make build" }, knownFailure: undefined },
    });
  });
});

describe("planBuild for an app that cannot be built", () => {
  it("rejects a folder that does not exist", async () => {
    expect.hasAssertions();

    const projectDir = path.join(await makeTempDir(), "missing");
    const subject = { command: [], cwd: CWD, platform, projectDir, rerun };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      failure: {
        detail: "Give the folder of the Next.js app with `--dir`.",
        headline: `${projectDir} is not a folder.`,
      },
      ok: false,
    });
  });
});

describe("planBuild for a folder it cannot look at", () => {
  it("says why it cannot look at the folder", async () => {
    expect.hasAssertions();

    const projectDir = path.resolve("locked", "app");
    const looked = vi.spyOn(fs, "stat").mockRejectedValueOnce(
      Object.assign(new Error("EACCES: permission denied"), {
        code: "EACCES",
      }),
    );

    await expect(
      planBuild({ command: [], cwd: CWD, platform, projectDir, rerun }),
    ).resolves.toStrictEqual({
      failure: {
        detail:
          "Let the user that runs this command open the folder and the folders above it, or give another folder with `--dir`.",
        headline: `Cannot look at the folder ${projectDir}: EACCES: permission denied.`,
      },
      ok: false,
    });

    looked.mockRestore();
  });
});

describe("planBuild for an app without a usable Next.js", () => {
  it("rejects an app without Next.js", async () => {
    expect.hasAssertions();

    const projectDir = await makeTempDir();
    const subject = { command: [], cwd: CWD, platform, projectDir, rerun };

    await expect(planBuild(subject)).resolves.toStrictEqual({
      failure: {
        detail:
          "Install the dependencies of the app first, for example with `npm install`, or give the folder of the app with `--dir`.",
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
        planBuild({ command, cwd: CWD, platform, projectDir, rerun }),
      ).resolves.toStrictEqual({
        failure: {
          detail:
            "Older versions do not report how their routes render. Upgrade Next.js to 16.2.0 or newer, for example with `npm install next@latest`, then run this again.",
          headline:
            "This app uses Next.js 15.5.4, and next-routes-lockfile needs 16.2.0 or newer.",
        },
        ok: false,
      });
    },
  );
});

describe("planBuild for an app whose Next.js cannot be read", () => {
  it.each<{ readonly command: readonly string[] }>([
    { command: [] },
    { command: ["npm", "run", "build"] },
  ])(
    "says what is wrong with it and how to go on, whatever builds it ($command)",
    async ({ command }) => {
      expect.hasAssertions();

      const projectDir = await makeTempDir();
      const packageDir = await installNext(projectDir, '{"name":"next"}');
      const manifest = path.join(packageDir, "package.json");

      await expect(
        planBuild({ command, cwd: CWD, platform, projectDir, rerun }),
      ).resolves.toStrictEqual({
        failure: {
          detail:
            "Reinstall the dependencies of the app, for example with `npm ci`, then run this again.",
          headline: `Cannot read the Next.js that ${projectDir} uses: ${manifest} names no version that can be read.`,
        },
        ok: false,
      });
    },
  );
});
