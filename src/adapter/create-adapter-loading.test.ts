import {
  NOWHERE,
  contextOf,
  moduleOf,
  runOf,
  wrapProject,
  writeProject,
} from "./wrapped-project.fixtures.js";
import { assert, describe, expect, it, vi } from "vitest";
import { INNER_ADAPTER_VARIABLE } from "../shared/environment.js";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// A class that is the adapter itself: its hooks are static, and they reach a
// private field that only the class can reach.
const STATIC_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default class Deploy {
    static #calls = [];

    static modifyConfig(config) {
      this.#calls.push("modifyConfig");
      return config;
    }

    static async onBuildComplete(context) {
      this.#calls.push("onBuildComplete");
      await fs.writeFile(
        path.join(context.projectDir, "calls"),
        this.#calls.join(" "),
      );
    }
  }
`;

// Its default export counts as false, so Next.js takes the module itself.
const MODULE_ADAPTER = `
  export default 0;
  export const name = "the-module-itself";
`;

// Leaves a file behind when the build completes.
const MARKING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default {
    name: "marking-adapter",
    onBuildComplete: async (context) => {
      await fs.writeFile(path.join(context.projectDir, "ran"), "");
    },
  };
`;

// Fails whatever imports it.
const UNLOADABLE = 'throw new Error("the adapter was imported");';

describe("loadAdapter around an adapter that is a function", () => {
  it("runs the static hooks of a class as that class", async () => {
    expect.hasAssertions();

    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(STATIC_ADAPTER),
    );
    const config = { reactStrictMode: true };
    const { modifyConfig } = adapter;
    assert(typeof modifyConfig === "function");
    const modified: unknown = await Reflect.apply(modifyConfig, adapter, [
      config,
    ]);
    await adapter.onBuildComplete(context);

    expect(adapter.name).toBe("Deploy");
    expect(modified).toBe(config);
    await expect(
      fs.readFile(path.join(projectDir, "calls"), "utf8"),
    ).resolves.toBe("modifyConfig onBuildComplete");
  });
});

describe("loadAdapter and the default export of a module", () => {
  it("takes the module itself when its default export counts as false", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(MODULE_ADAPTER));

    expect(adapter.name).toBe("the-module-itself");
  });
});

describe("loadAdapter told to wrap itself", () => {
  it("imports the module that it is told to wrap", async () => {
    expect.hasAssertions();

    await expect(wrapProject(moduleOf(UNLOADABLE))).rejects.toThrow(
      "the adapter was imported",
    );
  });

  it("wraps nothing when that module is its own, however the path is spelled", async () => {
    expect.hasAssertions();

    const projectDir = await writeProject(moduleOf(UNLOADABLE));
    const self = `${projectDir}${path.sep}.${path.sep}adapter.mjs`;
    const adapter = await loadAdapter(runOf(projectDir, "./adapter.mjs"), {
      ...NOWHERE,
      cwd: projectDir,
      self,
    });

    expect(adapter.name).toBe("next-routes-lockfile");
  });
});

describe("loadAdapter in the build of another app of the same run", () => {
  it("runs the adapter of that app, not of the app it records", async () => {
    expect.hasAssertions();

    const recorded = await writeProject(moduleOf(UNLOADABLE));
    const other = await writeProject(moduleOf(MARKING_ADAPTER));
    const adapter = await loadAdapter(runOf(recorded, "./adapter.mjs"), {
      ...NOWHERE,
      cwd: other,
    });

    expect(adapter.name).toBe("marking-adapter");
  });
});

describe("loadAdapter outside a run, told to wrap an adapter", () => {
  it("runs that adapter, found from the folder of the build, and records nothing", async () => {
    expect.hasAssertions();

    const projectDir = await writeProject(moduleOf(MARKING_ADAPTER));
    const adapter = await loadAdapter(
      { [INNER_ADAPTER_VARIABLE]: "./adapter.mjs" },
      { ...NOWHERE, cwd: projectDir },
    );
    await adapter.onBuildComplete(contextOf(projectDir));

    expect(adapter.name).toBe("marking-adapter");
    await expect(fs.readdir(projectDir)).resolves.toStrictEqual([
      "adapter.mjs",
      "ran",
    ]);
  });
});
