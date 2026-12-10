import {
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
  otherBuildsFileOf,
  staticExportFileOf,
} from "../shared/environment.js";
import { NOWHERE, contextOf } from "./wrapped-project.fixtures.js";
import {
  buildOf,
  localizedOf,
  mountedFunctionOf,
} from "../core/classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { Adapter } from "./create-adapter.js";
import type { BuildContext } from "./read-build.js";
import type { Environment } from "../shared/environment.js";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// One run of the command line, as the adapter sees it during the build.
interface Run {
  readonly context: BuildContext;
  readonly environment: Environment;
  readonly projectDir: string;
  readonly snapshotFile: string;
}

const HOME_PAGE_SNAPSHOT = "# next-routes-lockfile format 1\n/ dynamic\n";
// The entry of the prerender manifest for a metadata file that revalidates
// each hour, as Next.js writes it.
const NULL_VALUE: unknown = JSON.parse("null");
const HOURLY = {
  dataRoute: NULL_VALUE,
  initialRevalidateSeconds: 3600,
  srcRoute: "/sitemap.xml",
};

// No test here has another adapter, so where one would be looked for does
// not matter.
const load = async (environment: Environment): Promise<Adapter> => {
  const adapter = await loadAdapter(environment, NOWHERE);
  return adapter;
};

const startRun = async (): Promise<Run> => {
  const projectDir = await makeTempDir();
  const snapshotFile = path.join(projectDir, "snapshot.lock");
  return {
    context: contextOf(projectDir),
    environment: {
      [PROJECT_DIR_VARIABLE]: projectDir,
      [SNAPSHOT_FILE_VARIABLE]: snapshotFile,
    },
    projectDir,
    snapshotFile,
  };
};

describe("loadAdapter outside a run", () => {
  it("is an adapter that does nothing", async () => {
    expect.hasAssertions();

    const adapter = await load({});
    const context = contextOf(await makeTempDir());

    expect(adapter.name).toBe("next-routes-lockfile");
    expect(adapter["modifyConfig"]).toBeUndefined();
    expect(adapter["getCapabilities"]).toBeUndefined();
    await expect(adapter.onBuildComplete(context)).resolves.toBeUndefined();
  });

  it.each([PROJECT_DIR_VARIABLE, SNAPSHOT_FILE_VARIABLE])(
    "records nothing when only %s is set",
    async (variable) => {
      expect.hasAssertions();

      const run = await startRun();
      const written = vi.spyOn(fs, "writeFile").mockResolvedValue();
      const removed = vi.spyOn(fs, "rm").mockResolvedValue();
      const adapter = await load({
        [variable]: run.environment[variable],
      });
      await adapter.onBuildComplete(run.context);

      expect(written).not.toHaveBeenCalled();
      expect(removed).not.toHaveBeenCalled();

      vi.restoreAllMocks();

      await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([]);
    },
  );
});

describe("loadAdapter recording", () => {
  it("writes the routes of the build as lockfile text", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load(run.environment);
    await adapter.onBuildComplete(run.context);

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      HOME_PAGE_SNAPSHOT,
    );
  });

  it("records a route once for all locales", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load(run.environment);
    const pages = localizedOf("/about", ["en", "fr"]);
    await adapter.onBuildComplete({
      ...run.context,
      config: { i18n: { locales: ["en", "fr"] } },
      outputs: buildOf({ pages }).outputs,
    });

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      "# next-routes-lockfile format 1\n/about dynamic\n",
    );
  });

  it("records a route without the base path of the app", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load(run.environment);
    const appPages = [mountedFunctionOf("/news", "/docs")];
    await adapter.onBuildComplete({
      ...run.context,
      config: { basePath: "/docs" },
      outputs: buildOf({ appPages }).outputs,
    });

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      "# next-routes-lockfile format 1\n/news dynamic\n",
    );
  });
});

describe("loadAdapter without another adapter", () => {
  it("takes an empty path of another adapter for none", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load({
      ...run.environment,
      [INNER_ADAPTER_VARIABLE]: "",
    });
    await adapter.onBuildComplete(run.context);

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      HOME_PAGE_SNAPSHOT,
    );
  });
});

describe("loadAdapter and the prerender manifest", () => {
  it("records how often a metadata file revalidates", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const { distDir } = run.context;
    const sitemap = {
      filePath: path.join(distDir, "server", "app", "sitemap.xml.body"),
      id: "/sitemap.xml",
    };
    await fs.mkdir(distDir);
    await fs.writeFile(
      path.join(distDir, "prerender-manifest.json"),
      JSON.stringify({ routes: { "/sitemap.xml": HOURLY } }),
    );
    const adapter = await load(run.environment);
    await adapter.onBuildComplete({
      ...run.context,
      outputs: buildOf({ staticFiles: [sitemap] }).outputs,
    });

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      "# next-routes-lockfile format 1\n/sitemap.xml isr revalidate=3600\n",
    );
  });
});

describe("loadAdapter in a build of several apps", () => {
  it("records the app it was asked for under another spelling of its path", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load({
      ...run.environment,
      [PROJECT_DIR_VARIABLE]: `${run.projectDir}${path.sep}.`,
    });
    await adapter.onBuildComplete(run.context);

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      HOME_PAGE_SNAPSHOT,
    );
  });

  it("takes a folder whose name differs only in case for another app", async () => {
    expect.hasAssertions();

    const run = await startRun();
    // Two folders that a folder telling case apart may hold side by side.
    const resolved = vi
      .spyOn(fs, "realpath")
      .mockResolvedValueOnce(path.join(run.projectDir, "Web"))
      .mockResolvedValueOnce(path.join(run.projectDir, "web"));
    const adapter = await load(run.environment);
    await adapter.onBuildComplete(run.context);
    resolved.mockRestore();

    await expect(
      fs.access(otherBuildsFileOf(run.snapshotFile)),
    ).resolves.toBeUndefined();
    await expect(fs.access(run.snapshotFile)).rejects.toThrow("ENOENT");
  });

  it("writes no snapshot for another app, and notes each one that is built", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const docs = await makeTempDir();
    const admin = await makeTempDir();
    const notes = otherBuildsFileOf(run.snapshotFile);
    const adapter = await load(run.environment);
    await adapter.onBuildComplete(contextOf(docs));
    await adapter.onBuildComplete(contextOf(admin));

    await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([
      path.basename(notes),
    ]);
    await expect(fs.readFile(notes, "utf8")).resolves.toBe(
      `${JSON.stringify(docs)}\n${JSON.stringify(admin)}\n`,
    );
  });
});

describe("loadAdapter for a static export", () => {
  it("writes a note in place of routes, which an export has none of", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load(run.environment);
    await adapter.onBuildComplete({
      ...run.context,
      config: { output: "export" },
    });

    const note = staticExportFileOf(run.snapshotFile);

    await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([
      path.basename(note),
    ]);
    await expect(fs.readFile(note, "utf8")).resolves.toBe("");
  });
});

describe("loadAdapter when recording fails", () => {
  it("lets the build finish and writes down what went wrong", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const failureFile = failureFileOf(run.snapshotFile);
    const adapter = await load({
      ...run.environment,
      [PROJECT_DIR_VARIABLE]: path.join(run.projectDir, "missing"),
    });
    await adapter.onBuildComplete(run.context);

    await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([
      path.basename(failureFile),
    ]);
    await expect(fs.readFile(failureFile, "utf8")).resolves.toContain("ENOENT");
  });

  it("lets the build finish when nothing can be written at all", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await load({
      ...run.environment,
      [SNAPSHOT_FILE_VARIABLE]: path.join(run.projectDir, "missing", "file"),
    });

    await expect(adapter.onBuildComplete(run.context)).resolves.toBeUndefined();
    await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([]);
  });
});
