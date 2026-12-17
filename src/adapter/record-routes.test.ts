import { buildOf, functionsOf } from "../core/classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { failureFileOf, otherBuildsFileOf } from "../shared/environment.js";
import type { BuildContext } from "./read-build.js";
import type { Recording } from "./record-routes.js";
import { contextOf } from "./wrapped-project.fixtures.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { recordRoutes } from "./record-routes.js";

vi.setConfig({ testTimeout: 5000 });

const start = async (): Promise<Recording> => {
  const projectDir = await makeTempDir();
  return {
    command: ["node", "next", "build"],
    projectDir,
    snapshotFile: path.join(projectDir, "snapshot"),
  };
};

const forBuild = (projectDir: string, buildId: string): BuildContext => ({
  ...contextOf(projectDir),
  buildId,
  distDir: path.join(projectDir, buildId),
  outputs: buildOf({ appPages: functionsOf(`/${buildId}`) }).outputs,
});

const expected = (projectDir: string, buildId: string): string =>
  JSON.stringify({
    buildId,
    distDir: path.join(projectDir, buildId),
    lockfile: `# next-routes-lockfile format 1\n/${buildId} dynamic\n`,
    shells: [],
  });

const TWO_WRITES = 2;

describe(recordRoutes, () => {
  it("commits routes and provenance together when builds overlap", async () => {
    expect.hasAssertions();

    const run = await start();
    const { projectDir, snapshotFile } = run;
    const rename = vi.spyOn(fs, "rename");
    await Promise.all([
      recordRoutes(forBuild(projectDir, "first"), run),
      recordRoutes(forBuild(projectDir, "last"), run),
    ]);
    const commits = rename.mock.calls;
    rename.mockRestore();

    expect(commits.length).toBeGreaterThanOrEqual(TWO_WRITES);
    expect([
      expected(projectDir, "first"),
      expected(projectDir, "last"),
    ]).toContain(await fs.readFile(snapshotFile, "utf8"));
    await expect(fs.readdir(projectDir)).resolves.toStrictEqual(["snapshot"]);
  });

  it("keeps the target when the other-app note cannot be written", async () => {
    expect.hasAssertions();

    const run = await start();
    await recordRoutes(forBuild(run.projectDir, "target"), run);
    await fs.mkdir(otherBuildsFileOf(run.snapshotFile));
    await recordRoutes(contextOf(await makeTempDir()), run);

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      expected(run.projectDir, "target"),
    );
    await expect(fs.access(failureFileOf(run.snapshotFile))).rejects.toThrow(
      "ENOENT",
    );
  });

  it("leaves an error if publication itself failed", async () => {
    expect.hasAssertions();

    const run = await start();
    await fs.mkdir(run.snapshotFile);
    await recordRoutes(contextOf(run.projectDir), run);

    await expect(
      fs.readFile(failureFileOf(run.snapshotFile), "utf8"),
    ).resolves.toContain("it is not a file");
  });
});

const INVALID_NAME = 254;
const ANOTHER_NAME = 255;

describe("physical app names", () => {
  it("compares the original bytes even for names that would decode identically", async () => {
    expect.hasAssertions();

    const run = await start();
    const context = contextOf(run.projectDir);
    const lookup = vi
      .spyOn(fs, "realpath")
      .mockResolvedValueOnce(Buffer.from([INVALID_NAME]))
      .mockResolvedValueOnce(Buffer.from([ANOTHER_NAME]));
    await recordRoutes(context, run);
    const { calls } = lookup.mock;
    lookup.mockRestore();

    expect(calls).toStrictEqual([
      [run.projectDir, "buffer"],
      [run.projectDir, "buffer"],
    ]);
    await expect(fs.access(run.snapshotFile)).rejects.toThrow("ENOENT");
    await expect(
      fs.access(otherBuildsFileOf(run.snapshotFile)),
    ).resolves.toBeUndefined();
  });
});
