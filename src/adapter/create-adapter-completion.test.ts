import {
  COMPLETING_ADAPTER,
  OWN_PATH,
  endedBy,
  handingTo,
  modifyThrough,
} from "./handoff.fixtures.js";
import {
  NOWHERE,
  contextOf,
  moduleOf,
  runOf,
  wrapProject,
  writeProject,
} from "./wrapped-project.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { BuildContext } from "./read-build.js";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

vi.setConfig({ testTimeout: 5000 });

// Notes the adapter path that the config shows it at the end of the build.
const NOTING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default {
    name: "noting-adapter",
    onBuildComplete: ({ config, projectDir }) =>
      fs.writeFile(path.join(projectDir, "seen-path"), String(config.adapterPath)),
  };
`;

// From the module of Next.js that imports an adapter at the end of a build,
// `next/dist/build/adapter/build-complete.js`, to the folder of the project.
const FROM_BUILD_COMPLETE = "../../../../../complete.mjs";

// A build that loaded the Next.js installed in the project.
const nextLoadedIn = (projectDir: string): readonly string[] => [
  path.join(projectDir, "node_modules", "next", "dist", "server", "config.js"),
];

// The build of a project, reported with a config that names this adapter.
const finishedBuildOf = (projectDir: string): BuildContext => ({
  ...contextOf(projectDir),
  config: { adapterPath: OWN_PATH },
});

const seenPath = async (projectDir: string): Promise<string | undefined> => {
  const seen = await readTextIfPresent(path.join(projectDir, "seen-path"));
  return seen;
};

// Hands the end of the build on by `specifier`, in a build that has loaded
// the files that `loadedIn` gives for the project.
const handOffIn = async (
  specifier: string,
  loadedIn: (projectDir: string) => readonly string[],
): Promise<string> => {
  const projectDir = await writeProject(moduleOf(handingTo(specifier)));
  await fs.writeFile(path.join(projectDir, "complete.mjs"), COMPLETING_ADAPTER);
  const adapter = await loadAdapter(
    runOf(projectDir, path.join(projectDir, "adapter.mjs")),
    { ...NOWHERE, cwd: projectDir, loaded: loadedIn(projectDir) },
  );
  await modifyThrough(adapter, { adapterPath: OWN_PATH });
  await adapter.onBuildComplete(contextOf(projectDir));
  return projectDir;
};

describe("loadAdapter at the end of a build", () => {
  it("finds an adapter that a hook named by a relative path as Next.js finds it then", async () => {
    expect.hasAssertions();

    const projectDir = await handOffIn(FROM_BUILD_COMPLETE, nextLoadedIn);

    await expect(endedBy(projectDir)).resolves.toBe("completing");
  });

  it("finds it from the folder of the build when that Next.js is not loaded", async () => {
    expect.hasAssertions();

    const projectDir = await handOffIn("./complete.mjs", () => []);

    await expect(endedBy(projectDir)).resolves.toBe("completing");
  });

  it("shows the adapter it wraps its own path, then the config as it was", async () => {
    expect.hasAssertions();

    const { adapter, projectDir } = await wrapProject(moduleOf(NOTING_ADAPTER));
    const context = finishedBuildOf(projectDir);

    await adapter.onBuildComplete(context);

    await expect(seenPath(projectDir)).resolves.toBe("./adapter.mjs");
    expect(context.config).toStrictEqual({ adapterPath: OWN_PATH });
  });

  it("shows an adapter that it handed the build on to the path that named it", async () => {
    expect.hasAssertions();

    const projectDir = await writeProject(moduleOf(""));
    const noting = path.join(projectDir, "noting.mjs");
    await fs.writeFile(noting, NOTING_ADAPTER);
    await fs.writeFile(path.join(projectDir, "adapter.mjs"), handingTo(noting));
    const adapter = await loadAdapter(runOf(projectDir, "./adapter.mjs"), {
      ...NOWHERE,
      cwd: projectDir,
    });

    await modifyThrough(adapter, { adapterPath: OWN_PATH });
    await adapter.onBuildComplete(finishedBuildOf(projectDir));

    await expect(seenPath(projectDir)).resolves.toBe(noting);
  });
});
