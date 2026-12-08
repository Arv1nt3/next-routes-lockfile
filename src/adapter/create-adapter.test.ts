import {
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  failureFileOf,
} from "../shared/environment.js";
import {
  buildOf,
  functionsOf,
  mountedFunctionOf,
} from "../core/classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { BuildContext } from "./record-routes.js";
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
// The entry of the prerender manifest for a route that revalidates each hour.
const HOURLY = { initialRevalidateSeconds: 3600 };

const contextOf = (projectDir: string): BuildContext => ({
  config: {},
  distDir: path.join(projectDir, ".next"),
  outputs: buildOf({ appPages: functionsOf("/") }).outputs,
  projectDir,
});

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

    const adapter = await loadAdapter({});
    const context = contextOf(await makeTempDir());

    expect(adapter["name"]).toBe("next-routes-lockfile");
    await expect(adapter.onBuildComplete(context)).resolves.toBeUndefined();
  });

  it.each([PROJECT_DIR_VARIABLE, SNAPSHOT_FILE_VARIABLE])(
    "records nothing when only %s is set",
    async (variable) => {
      expect.hasAssertions();

      const run = await startRun();
      const adapter = await loadAdapter({
        [variable]: run.environment[variable],
      });
      await adapter.onBuildComplete(run.context);

      await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([]);
    },
  );
});

describe("loadAdapter recording", () => {
  it("writes the routes of the build as lockfile text", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await loadAdapter(run.environment);
    await adapter.onBuildComplete(run.context);

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      HOME_PAGE_SNAPSHOT,
    );
  });

  it("records a route once for all locales", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await loadAdapter(run.environment);
    const pages = functionsOf("/about", "/en/about", "/fr/about");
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
    const adapter = await loadAdapter(run.environment);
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
    const adapter = await loadAdapter({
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
    const adapter = await loadAdapter(run.environment);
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
    const adapter = await loadAdapter({
      ...run.environment,
      [PROJECT_DIR_VARIABLE]: `${run.projectDir}${path.sep}.`,
    });
    await adapter.onBuildComplete(run.context);

    await expect(fs.readFile(run.snapshotFile, "utf8")).resolves.toBe(
      HOME_PAGE_SNAPSHOT,
    );
  });

  it("leaves the snapshot alone when another app is built", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const adapter = await loadAdapter(run.environment);
    await adapter.onBuildComplete(contextOf(await makeTempDir()));

    await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([]);
  });
});

describe("loadAdapter when recording fails", () => {
  it("lets the build finish and writes down what went wrong", async () => {
    expect.hasAssertions();

    const run = await startRun();
    const failureFile = failureFileOf(run.snapshotFile);
    const adapter = await loadAdapter({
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
    const adapter = await loadAdapter({
      ...run.environment,
      [SNAPSHOT_FILE_VARIABLE]: path.join(run.projectDir, "missing", "file"),
    });

    await expect(adapter.onBuildComplete(run.context)).resolves.toBeUndefined();
    await expect(fs.readdir(run.projectDir)).resolves.toStrictEqual([]);
  });
});
