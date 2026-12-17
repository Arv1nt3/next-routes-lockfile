import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  recorderPath,
} from "../shared/environment.js";
import { NOWHERE, runOf } from "./wrapped-project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import { modifyThrough } from "./handoff.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// A monorepo whose root and whose app each install a package of the same
// name, as the adapter of the project, with different contents. The build
// runs at the root, and the Next.js of the app builds the app.
interface Monorepo {
  readonly appDir: string;
  readonly root: string;
}

const PACKAGE = "deploy-adapter";

const installAdapter = async (folder: string, name: string): Promise<void> => {
  const packageDir = path.join(folder, "node_modules", PACKAGE);
  await fs.mkdir(packageDir, { recursive: true });
  const manifest = { main: "adapter.mjs", name: PACKAGE };
  await fs.writeFile(
    path.join(packageDir, "package.json"),
    JSON.stringify(manifest),
  );
  await fs.writeFile(
    path.join(packageDir, "adapter.mjs"),
    `export default { name: ${JSON.stringify(name)} };`,
  );
};

const writeMonorepo = async (): Promise<Monorepo> => {
  const root = await makeTempDir();
  const appDir = path.join(root, "apps", "web");
  await installAdapter(root, "adapter of the root");
  await installAdapter(appDir, "adapter of the app");
  return { appDir, root };
};

const nextModuleOf = (appDir: string, ...file: readonly string[]): string =>
  path.join(appDir, "node_modules", ...file);

// Loads the adapter in a build that runs at the root and has loaded `files`.
const nameOfWrapped = async (
  { appDir, root }: Monorepo,
  files: readonly string[],
): Promise<string> => {
  const adapter = await loadAdapter(runOf(appDir, PACKAGE), {
    ...NOWHERE,
    cwd: root,
    loaded: files,
  });
  return adapter.name;
};

describe("loadAdapter in a build that runs outside the app", () => {
  it("finds the adapter as the Next.js that runs the build finds it", async () => {
    expect.hasAssertions();

    const monorepo = await writeMonorepo();
    const loaded = [
      path.join(monorepo.root, "build.mjs"),
      nextModuleOf(monorepo.appDir, "next", "dist", "server", "config.js"),
    ];

    await expect(nameOfWrapped(monorepo, loaded)).resolves.toBe(
      "adapter of the app",
    );
  });
});

const orderOf = (
  first: boolean,
  outer: string,
  current: string,
): readonly string[] => (first ? [outer, current] : [current, outer]);

describe("loadAdapter with more than one Next.js installation", () => {
  it.each([
    [true, "bin/next"],
    [false, "bin/next"],
    [true, "compiled/jest-worker/processChild.js"],
    [false, "compiled/jest-worker/threadChild.js"],
    [true, "lib/worker/worker-process-child.js"],
    [false, "lib/worker/worker-thread-child.js"],
  ] as const)(
    "binds to the executing Next.js even with another copy loaded first (%s) in %s",
    async (first, launch) => {
      expect.hasAssertions();

      const { appDir, root } = await writeMonorepo();
      const current = nextModuleOf(
        appDir,
        "next",
        "dist",
        "server",
        "config.js",
      );
      const outer = nextModuleOf(root, "next", "dist", "server", "config.js");
      const bin = nextModuleOf(appDir, "next", "dist", launch);
      const adapter = await loadAdapter(runOf(appDir, PACKAGE), {
        ...NOWHERE,
        argv: ["node", bin, "build"],
        cwd: root,
        loaded: orderOf(first, outer, current),
      });

      expect(adapter.name).toBe("adapter of the app");
    },
  );

  it("refuses ambiguous loader ownership before importing either package", async () => {
    expect.hasAssertions();

    const monorepo = await writeMonorepo();
    const files = [monorepo.root, monorepo.appDir].map((folder) =>
      nextModuleOf(folder, "next", "dist", "server", "config.js"),
    );

    await expect(nameOfWrapped(monorepo, files)).rejects.toThrow(
      new Error(
        "Cannot choose an adapter because multiple Next.js installations are loaded. Remove the preload or run the build with a single Next.js installation. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run `./node_modules/.bin/next-routes-lockfile check`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run `yarn next-routes-lockfile check` if no script has that name.",
      ),
    );
  });
});

describe("loadAdapter without a loaded Next.js installation", () => {
  it("finds it from the folder of the build when that Next.js is not loaded", async () => {
    expect.hasAssertions();

    const monorepo = await writeMonorepo();
    // Files of the app that are not that module of Next.js.
    const loaded = [
      nextModuleOf(monorepo.appDir, "other", "dist", "server", "config.js"),
      nextModuleOf(monorepo.appDir, "next", "server", "config.js"),
      nextModuleOf(monorepo.appDir, "next", "dist", "config.js"),
      nextModuleOf(monorepo.appDir, "next", "dist", "server"),
    ];

    await expect(nameOfWrapped(monorepo, loaded)).resolves.toBe(
      "adapter of the root",
    );
  });
});

describe("other modules from a Next.js package", () => {
  it("does not mistake the sources or shared options for the running config loader", async () => {
    expect.hasAssertions();

    const project = await writeMonorepo();
    const loaded = [
      nextModuleOf(project.appDir, "next", "src", "server", "config.js"),
      nextModuleOf(
        project.appDir,
        "next",
        "dist",
        "server",
        "config-shared.js",
      ),
    ];

    await expect(nameOfWrapped(project, loaded)).resolves.toBe(
      "adapter of the root",
    );
  });
});

describe("the installed Next command", () => {
  it("selects the loaded entry module when the argument names a package manager symlink", async () => {
    expect.hasAssertions();

    const { appDir, root } = await writeMonorepo();
    const loaded = [root, appDir].map((folder) =>
      nextModuleOf(folder, "next", "dist", "server", "config.js"),
    );
    const adapter = await loadAdapter(runOf(appDir, PACKAGE), {
      ...NOWHERE,
      argv: ["node", nextModuleOf(appDir, ".bin", "next"), "build"],
      cwd: root,
      loaded,
      main: nextModuleOf(appDir, "next", "dist", "bin", "next"),
    });

    expect(adapter.name).toBe("adapter of the app");
  });
});

const aliasOf = async (appDir: string, metadata: string): Promise<string> => {
  const root = nextModuleOf(appDir, "next-beta");
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, "package.json"), metadata);
  return path.join(root, "dist", "server", "config.js");
};
const NEXT = '{"name":"next"}';

describe("the package that loaded the configuration", () => {
  it("binds to a Next.js installation under an alias", async () => {
    expect.hasAssertions();

    const project = await writeMonorepo();
    const alias = await aliasOf(project.appDir, NEXT);

    await expect(nameOfWrapped(project, [alias])).resolves.toBe(
      "adapter of the app",
    );
  });

  it.each(['{"name":"different"}', "null"])(
    "ignores an unrelated package with metadata %s",
    async (metadata) => {
      expect.hasAssertions();

      const project = await writeMonorepo();
      const alias = await aliasOf(project.appDir, metadata);

      await expect(nameOfWrapped(project, [alias])).resolves.toBe(
        "adapter of the root",
      );
    },
  );

  it("checks again when an aliased loader starts after the recorder was imported", async () => {
    expect.hasAssertions();

    const { appDir, root } = await writeMonorepo();
    const loaded = [nextModuleOf(root, "next", "dist", "server", "config.js")];
    const adapterPath = recorderPath(ADAPTER_PATH);
    const environment = {
      [ADAPTER_PATH_VARIABLE]: adapterPath,
      [INNER_ADAPTER_VARIABLE]: PACKAGE,
    };
    const adapter = await loadAdapter(environment, {
      ...NOWHERE,
      cwd: root,
      get loaded(): readonly string[] {
        return [...loaded];
      },
    });
    loaded.push(await aliasOf(appDir, NEXT));

    await expect(modifyThrough(adapter, { adapterPath })).rejects.toThrow(
      "multiple Next.js",
    );
  });
});
