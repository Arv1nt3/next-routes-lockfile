import {
  ADAPTER_PATH,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  otherBuildsFileOf,
} from "../shared/environment.js";
import type { BuildCommand, RunBuild } from "./run-build.js";
import { buildThatRecords, recordingOf } from "./project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Environment } from "../shared/environment.js";
import { ISSUES_URL } from "../report/render.js";
import { PRICING } from "../report/report.fixtures.js";
import fs from "node:fs/promises";
import path from "node:path";
import { recordBuild } from "./record-build.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const PROJECT_DIR = path.resolve("work", "app");
const COMMAND: BuildCommand = {
  arguments: [],
  cwd: PROJECT_DIR,
  file: "next build",
  shell: true,
  text: "next build",
};
const RECORDING = recordingOf([PRICING]);
// What the adapter writes for that build.
const RECORDED_TEXT = serializeLockfile(RECORDING.routes);

// Runs `recordBuild` with a stand-in build and gives back what that build saw.
const record = async (
  build: RunBuild,
  environment: Environment = {},
): Promise<{
  readonly attempt: Awaited<ReturnType<typeof recordBuild>>;
  readonly seen: Environment;
}> => {
  let seen: Environment = {};
  const attempt = await recordBuild(COMMAND, {
    build: async (command, buildEnvironment) => {
      seen = buildEnvironment;
      const succeeded = await build(command, buildEnvironment);
      return succeeded;
    },
    environment,
    projectDir: PROJECT_DIR,
  });
  return { attempt, seen };
};

describe(recordBuild, () => {
  it("gives the routes that the build recorded", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords(RECORDED_TEXT));

    expect(attempt).toStrictEqual({ ok: true, value: RECORDING });
  });

  it("attaches the adapter and tells it which app to record", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), { PATH: "/usr/bin" });

    expect(seen).toMatchObject({
      NEXT_ADAPTER_PATH: ADAPTER_PATH,
      NEXT_ROUTES_LOCKFILE_DIR: PROJECT_DIR,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: undefined,
      PATH: "/usr/bin",
    });
    expect(path.isAbsolute(String(seen[SNAPSHOT_FILE_VARIABLE]))).toBe(true);
  });

  it("keeps an adapter that the environment already set", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      NEXT_ADAPTER_PATH: "/deploy/adapter.js",
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "/stale/adapter.js",
    });

    expect(seen).toMatchObject({
      NEXT_ADAPTER_PATH: ADAPTER_PATH,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "/deploy/adapter.js",
    });
  });

  it("takes an empty NEXT_ADAPTER_PATH for no adapter, as Next.js does", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      NEXT_ADAPTER_PATH: "",
    });

    expect(seen).toMatchObject({
      NEXT_ADAPTER_PATH: ADAPTER_PATH,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: undefined,
    });
  });

  it("starts the build without the token that writes the comment", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      GITHUB_REF: "refs/pull/7/merge",
      NEXT_ROUTES_LOCKFILE_TOKEN: "token-of-the-job",
    });

    expect(seen).toMatchObject({
      GITHUB_REF: "refs/pull/7/merge",
      NEXT_ROUTES_LOCKFILE_TOKEN: undefined,
    });
  });
});

// A build command may run the command line once more. That second run starts
// with the variables the first one gave to its build.
describe("recordBuild inside the build of another run", () => {
  const OUTER_ADAPTER = "/npx/next-routes-lockfile/dist/adapter.js";
  const OUTER_SNAPSHOT = "/tmp/outer/routes.lock";

  it("keeps the adapter of the project that the first run put aside", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      NEXT_ADAPTER_PATH: OUTER_ADAPTER,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "/deploy/adapter.js",
      NEXT_ROUTES_LOCKFILE_SNAPSHOT: OUTER_SNAPSHOT,
    });

    expect(seen).toMatchObject({
      NEXT_ADAPTER_PATH: ADAPTER_PATH,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "/deploy/adapter.js",
    });
    expect(seen[SNAPSHOT_FILE_VARIABLE]).not.toBe(OUTER_SNAPSHOT);
  });

  it("wraps no adapter when the project has none", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      NEXT_ADAPTER_PATH: OUTER_ADAPTER,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "",
      NEXT_ROUTES_LOCKFILE_SNAPSHOT: OUTER_SNAPSHOT,
    });

    expect(seen).toMatchObject({
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: undefined,
    });
  });

  it("takes an empty snapshot variable for no other run", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      NEXT_ADAPTER_PATH: "/deploy/adapter.js",
      NEXT_ROUTES_LOCKFILE_SNAPSHOT: "",
    });

    expect(seen).toMatchObject({
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "/deploy/adapter.js",
    });
  });
});

describe("recordBuild cleanup", () => {
  it("removes its working folder when the build is done", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(RECORDED_TEXT));
    const scratchDir = path.dirname(String(seen[SNAPSHOT_FILE_VARIABLE]));

    await expect(fs.stat(scratchDir)).rejects.toThrow("ENOENT");
  });

  it("removes its working folder when the build cannot start", async () => {
    expect.hasAssertions();

    let scratchDir = "";
    const build: RunBuild = async (_command, environment) => {
      scratchDir = path.dirname(String(environment[SNAPSHOT_FILE_VARIABLE]));
      await fs.access(scratchDir);
      throw new Error("spawn failed");
    };

    await expect(record(build)).rejects.toThrow("spawn failed");
    await expect(fs.stat(scratchDir)).rejects.toThrow("ENOENT");
  });
});

describe("recordBuild failures", () => {
  it("reports a build that failed", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async () => {
      await Promise.resolve();
      return false;
    });

    expect(attempt).toStrictEqual({
      failure: {
        detail:
          "This command failed:\n\n    next build\n\nFix the build and run this again.",
        headline: "The build failed, so its routes could not be recorded.",
      },
      ok: false,
    });
  });

  it("explains a build that did not report", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords());

    expect(attempt).toMatchObject({
      failure: { headline: "The build finished without reporting its routes." },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain("withRoutesLockfile");
  });

  it("refuses a build without routes, as a static export has none to lock", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords(serializeLockfile([])));

    expect(attempt).toMatchObject({
      failure: { headline: "The build reported no routes." },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain("is not a static export");
    expect(JSON.stringify(attempt)).toContain(ISSUES_URL);
  });
});

describe("recordBuild for a build of other apps", () => {
  it("names the app that the build command built in place of this one", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async (_command, environment) => {
      const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
      await fs.writeFile(
        otherBuildsFileOf(snapshotFile),
        `${path.join(PROJECT_DIR, "docs")}\n`,
      );
      return true;
    });

    expect(attempt).toMatchObject({
      failure: { headline: "The build finished without reporting its routes." },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain(
      String.raw`looked for the app in the current folder, and the build command built:\n\n    docs\n\n`,
    );
  });
});

describe("recordBuild defects", () => {
  it("asks for a report when the adapter could not record the routes", async () => {
    expect.hasAssertions();

    const { attempt } = await record(async (_command, environment) => {
      const snapshotFile = String(environment[SNAPSHOT_FILE_VARIABLE]);
      await fs.writeFile(
        failureFileOf(snapshotFile),
        "TypeError: boom\n\n    at record\n",
      );
      return true;
    });

    expect(attempt).toStrictEqual({
      failure: {
        detail: `This is a bug. Please report it at ${ISSUES_URL} with these details:\n\n    TypeError: boom\n\n        at record`,
        headline:
          "next-routes-lockfile could not record the routes of this build.",
      },
      ok: false,
    });
  });

  it("asks for a report when the recorded routes cannot be read", async () => {
    expect.hasAssertions();

    const { attempt } = await record(buildThatRecords("garbage\n"));

    expect(attempt).toMatchObject({
      failure: {
        headline:
          "next-routes-lockfile could not record the routes of this build.",
      },
      ok: false,
    });
    expect(JSON.stringify(attempt)).toContain(
      "line 1: expected the first line to be",
    );
  });
});
