import { ADAPTER_PATH, SNAPSHOT_FILE_VARIABLE } from "../shared/environment.js";
import { PROJECT_DIR, record } from "./recorded-build.fixtures.js";
import { buildThatRecords, recordingOf } from "./project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { PRICING } from "../report/report.fixtures.js";
import type { RunBuild } from "./run-build.js";
import fs from "node:fs/promises";
import path from "node:path";
import { recordBuild } from "./record-build.js";
import { serializeLockfile } from "../core/lockfile.js";

vi.setConfig({ testTimeout: 5000 });

const RECORDING = recordingOf([PRICING]);
// What the adapter writes for that build.
const RECORDED_TEXT = serializeLockfile(RECORDING.routes);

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
      NEXT_ADAPTER_PATH: `${path.dirname(ADAPTER_PATH)}${path.sep}adapter${path.sep}..${path.sep}adapter.js`,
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
      NEXT_ADAPTER_PATH: `${path.dirname(ADAPTER_PATH)}${path.sep}adapter${path.sep}..${path.sep}adapter.js`,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: "/deploy/adapter.js",
    });
  });

  it("takes an empty NEXT_ADAPTER_PATH for no adapter, as Next.js does", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      NEXT_ADAPTER_PATH: "",
    });

    expect(seen).toMatchObject({
      NEXT_ADAPTER_PATH: `${path.dirname(ADAPTER_PATH)}${path.sep}adapter${path.sep}..${path.sep}adapter.js`,
      NEXT_ROUTES_LOCKFILE_INNER_ADAPTER: undefined,
    });
  });
});

describe("recordBuild and action credentials", () => {
  it("starts the build without the token that writes the comment", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      GITHUB_REF: "refs/pull/7/merge",
      GITHUB_TOKEN: "build-access",
      NEXT_ROUTES_LOCKFILE_ACTION: "registry",
      NEXT_ROUTES_LOCKFILE_BINDINGS: "stale",
      NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: "bot",
      NEXT_ROUTES_LOCKFILE_TOKEN: "token-of-the-job",
    });

    expect(seen).toMatchObject({
      GITHUB_REF: "refs/pull/7/merge",
      GITHUB_TOKEN: "build-access",
      NEXT_ROUTES_LOCKFILE_ACTION: undefined,
      NEXT_ROUTES_LOCKFILE_BINDINGS: undefined,
      NEXT_ROUTES_LOCKFILE_COMMENT_AUTHOR: undefined,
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
      NEXT_ADAPTER_PATH: `${path.dirname(ADAPTER_PATH)}${path.sep}adapter${path.sep}..${path.sep}adapter.js`,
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

    const { attempt } = await record(build);

    expect(attempt.ok).toBe(false);
    await expect(fs.stat(scratchDir)).rejects.toThrow("ENOENT");
  });
});

describe("the dedicated comment token", () => {
  it("removes all aliases before the child is started", async () => {
    expect.hasAssertions();

    const { seen } = await record(buildThatRecords(), {
      Next_Routes_Lockfile_Token: "mixed",
      PATH: "keep",
      next_routes_lockfile_token: "lower",
    });

    expect(Object.keys(seen)).not.toContain("next_routes_lockfile_token");
    expect(Object.keys(seen)).not.toContain("Next_Routes_Lockfile_Token");
    expect(seen["PATH"]).toBe("keep");
  });
});
