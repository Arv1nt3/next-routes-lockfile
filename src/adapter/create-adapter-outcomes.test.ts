import {
  BUILD_ID,
  NOWHERE,
  SNAPSHOT_NAME,
  contextOf,
} from "./wrapped-project.fixtures.js";
import {
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  partialBuildFileOf,
  recordedBuildFileOf,
  staticExportFileOf,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import type { Adapter } from "./create-adapter.js";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// One run of the command line, with the adapter that its build loads.
interface Run {
  readonly adapter: Adapter;
  readonly projectDir: string;
  readonly snapshotFile: string;
}

const HOME_PAGE_SNAPSHOT = "# next-routes-lockfile format 1\n/ dynamic\n";
const COMPILE_ONLY = ["--experimental-build-mode", "compile"];

// Starts a run whose build was started with `options` after `next build`.
const startRun = async (options: readonly string[] = []): Promise<Run> => {
  const projectDir = await makeTempDir();
  const snapshotFile = path.join(projectDir, SNAPSHOT_NAME);
  const environment = {
    [PROJECT_DIR_VARIABLE]: projectDir,
    [SNAPSHOT_FILE_VARIABLE]: snapshotFile,
  };
  const adapter = await loadAdapter(environment, {
    ...NOWHERE,
    argv: [...NOWHERE.argv, ...options],
  });
  return { adapter, projectDir, snapshotFile };
};

const buildServer = async ({ adapter, projectDir }: Run): Promise<void> => {
  await adapter.onBuildComplete(contextOf(projectDir));
};

const buildExport = async ({ adapter, projectDir }: Run): Promise<void> => {
  await adapter.onBuildComplete({
    ...contextOf(projectDir),
    config: { output: "export" },
  });
};

// The files that the builds of a run left in the folder of the app.
const filesOf = async ({ projectDir }: Run): Promise<string[]> => {
  const files = await fs.readdir(projectDir);
  return files;
};

describe("loadAdapter for a build of part of the app", () => {
  it("writes the option that left the rest out in place of routes", async () => {
    expect.hasAssertions();

    const run = await startRun(COMPILE_ONLY);
    await buildServer(run);

    const note = partialBuildFileOf(run.snapshotFile);

    await expect(filesOf(run)).resolves.toStrictEqual([path.basename(note)]);
    await expect(fs.readFile(note, "utf8")).resolves.toBe(
      "--experimental-build-mode compile",
    );
  });

  it("writes the note of a static export all the same", async () => {
    expect.hasAssertions();

    const run = await startRun(COMPILE_ONLY);
    await buildExport(run);

    await expect(filesOf(run)).resolves.toStrictEqual([
      path.basename(staticExportFileOf(run.snapshotFile)),
    ]);
  });
});

describe("loadAdapter for a build command that builds the app twice", () => {
  it("keeps the routes of a server build after a static export", async () => {
    expect.hasAssertions();

    const run = await startRun();
    await buildExport(run);
    await buildServer(run);

    const note = recordedBuildFileOf(run.snapshotFile);

    await expect(filesOf(run)).resolves.toStrictEqual([
      SNAPSHOT_NAME,
      path.basename(note),
    ]);
    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      HOME_PAGE_SNAPSHOT,
    );
    await expect(fs.readFile(note, "utf8")).resolves.toBe(
      JSON.stringify({
        buildId: BUILD_ID,
        distDir: path.join(run.projectDir, ".next"),
      }),
    );
  });

  it("keeps only the note of a static export after a server build", async () => {
    expect.hasAssertions();

    const run = await startRun();
    await buildServer(run);
    await buildExport(run);

    await expect(filesOf(run)).resolves.toStrictEqual([
      path.basename(staticExportFileOf(run.snapshotFile)),
    ]);
  });

  it("keeps only why the routes of the last build could not be recorded", async () => {
    expect.hasAssertions();

    const run = await startRun();
    await buildServer(run);
    // A folder that is not there cannot be compared with the app.
    await run.adapter.onBuildComplete(
      contextOf(path.join(run.projectDir, "missing")),
    );

    await expect(filesOf(run)).resolves.toStrictEqual([
      path.basename(failureFileOf(run.snapshotFile)),
    ]);
  });
});
