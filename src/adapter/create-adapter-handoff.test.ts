import {
  NOWHERE,
  SNAPSHOT_NAME,
  contextOf,
  moduleOf,
  runOf,
  wrapProject,
  writeProject,
} from "./wrapped-project.fixtures.js";
import { assert, describe, expect, it, vi } from "vitest";
import type { Adapter } from "./create-adapter.js";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import path from "node:path";
import { readTextIfPresent } from "../shared/files.js";

vi.setConfig({ testTimeout: 5000 });

// The path of this adapter, as the config names it while a run is under way.
const OWN_PATH = "/deploy/next-routes-lockfile/adapter.js";
const PHASE = "phase-production-build";

// Hands the end of the build to the adapter in `complete.mjs` beside it, as
// an adapter that configures and one that deploys may share the work.
const HANDING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";
  import { fileURLToPath } from "node:url";

  export default {
    name: "handing-adapter",
    modifyConfig: (config) => ({
      ...config,
      adapterPath: fileURLToPath(new URL("./complete.mjs", import.meta.url)),
    }),
    onBuildComplete: (context) =>
      fs.writeFile(path.join(context.projectDir, "ended-by"), "handing"),
  };
`;

const COMPLETING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default {
    name: "completing-adapter",
    onBuildComplete: (context) =>
      fs.writeFile(path.join(context.projectDir, "ended-by"), "completing"),
  };
`;

// Hands the end of the build to the adapter beside the path that the config
// gives for it, which is where the project put it.
const CONFIG_RELATIVE_ADAPTER = `
  import path from "node:path";

  export default {
    name: "config-relative-adapter",
    modifyConfig: (config) => ({
      ...config,
      adapterPath: path.join(path.dirname(config.adapterPath), "complete.mjs"),
    }),
  };
`;

// Takes the adapter out of the config, so that none ends the build.
const DROPPING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default {
    name: "dropping-adapter",
    modifyConfig: ({ adapterPath, ...config }) => config,
    onBuildComplete: (context) =>
      fs.writeFile(path.join(context.projectDir, "ended-by"), "dropping"),
  };
`;

// Keeps the adapter of the config, and notes what Next.js tells it.
const NOTING_ADAPTER = `
  export default {
    modifyConfig: (config, { phase }) => ({ ...config, phase }),
  };
`;

const NOTHING_ADAPTER = `
  export default {
    modifyConfig: () => undefined,
  };
`;

// Calls `modifyConfig` as Next.js does: as a method of the adapter, with the
// config and what Next.js says about the run.
const modifyThrough = async (
  adapter: Adapter,
  config: object,
): Promise<unknown> => {
  const { modifyConfig } = adapter;
  assert(typeof modifyConfig === "function");
  const modified: unknown = await Reflect.apply(modifyConfig, adapter, [
    config,
    { phase: PHASE },
  ]);
  return modified;
};

// The name of the adapter whose hook ended the build, if one did.
const endedBy = async (projectDir: string): Promise<string | undefined> => {
  const name = await readTextIfPresent(path.join(projectDir, "ended-by"));
  return name;
};

describe("loadAdapter around an adapter that hands the build on", () => {
  it("records the routes, then lets the adapter that it named end the build", async () => {
    expect.hasAssertions();

    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(HANDING_ADAPTER),
    );
    await fs.writeFile(
      path.join(projectDir, "complete.mjs"),
      COMPLETING_ADAPTER,
    );
    const config = { adapterPath: OWN_PATH, reactStrictMode: true };

    await expect(modifyThrough(adapter, config)).resolves.toStrictEqual(config);

    await adapter.onBuildComplete(context);

    expect(adapter.name).toBe("completing-adapter");
    await expect(endedBy(projectDir)).resolves.toBe("completing");
    await expect(
      fs.access(path.join(projectDir, SNAPSHOT_NAME)),
    ).resolves.toBeUndefined();
  });

  it("shows the adapter the path that the project gave for it", async () => {
    expect.hasAssertions();

    const projectDir = await writeProject(moduleOf(CONFIG_RELATIVE_ADAPTER));
    await fs.writeFile(
      path.join(projectDir, "complete.mjs"),
      COMPLETING_ADAPTER,
    );
    const adapter = await loadAdapter(
      runOf(projectDir, path.join(projectDir, "adapter.mjs")),
      { ...NOWHERE, cwd: projectDir },
    );
    const config = { adapterPath: OWN_PATH };

    await expect(modifyThrough(adapter, config)).resolves.toStrictEqual(config);

    await adapter.onBuildComplete(contextOf(projectDir));

    await expect(endedBy(projectDir)).resolves.toBe("completing");
  });

  it("records the routes, and lets no adapter end a build whose config names none", async () => {
    expect.hasAssertions();

    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(DROPPING_ADAPTER),
    );
    const config = { adapterPath: OWN_PATH, reactStrictMode: true };

    await expect(modifyThrough(adapter, config)).resolves.toStrictEqual(config);

    await adapter.onBuildComplete(context);

    expect(adapter.name).toBe("next-routes-lockfile");
    await expect(endedBy(projectDir)).resolves.toBeUndefined();
    await expect(
      fs.access(path.join(projectDir, SNAPSHOT_NAME)),
    ).resolves.toBeUndefined();
  });
});

describe("loadAdapter around an adapter that keeps the adapter of the config", () => {
  it("returns the config that the adapter returns, given what Next.js gave it", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(NOTING_ADAPTER));

    await expect(
      modifyThrough(adapter, { adapterPath: OWN_PATH }),
    ).resolves.toStrictEqual({ adapterPath: OWN_PATH, phase: PHASE });
  });

  it("returns what the adapter returns when that is no config", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(NOTHING_ADAPTER));

    await expect(
      modifyThrough(adapter, { adapterPath: OWN_PATH }),
    ).resolves.toBeUndefined();
  });
});
