import { NOWHERE, runOf } from "./wrapped-project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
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
