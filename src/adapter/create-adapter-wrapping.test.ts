import {
  INNER_ADAPTER_VARIABLE,
  PROJECT_DIR_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { assert, describe, expect, it, vi } from "vitest";
import { buildOf, functionsOf } from "../core/classify.fixtures.js";
import type { Adapter } from "./create-adapter.js";
import type { BuildContext } from "./record-routes.js";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

// The adapter a project already has: a module in the project, and the way
// the project refers to it.
interface InnerModule {
  readonly file: string;
  readonly source: string;
  readonly specifier: string;
}

interface DescribedModule extends InnerModule {
  readonly format: string;
}

interface WrappedProject {
  readonly adapter: Adapter;
  readonly context: BuildContext;
  readonly projectDir: string;
}

const HOME_PAGE_SNAPSHOT = "# next-routes-lockfile format 1\n/ dynamic\n";
const SNAPSHOT_NAME = "snapshot.lock";

// Copies the snapshot when the build completes, which shows that the routes
// were recorded before the wrapped adapter ran.
const COPYING_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  export default {
    name: "copying-adapter",
    modifyConfig: (config) => ({ ...config, modified: true }),
    onBuildComplete: async (context) => {
      await fs.copyFile(
        path.join(context.projectDir, "${SNAPSHOT_NAME}"),
        path.join(context.projectDir, "seen-by-inner-adapter"),
      );
    },
  };
`;

// Keeps what it did in a private field, which only the instance itself can
// reach, and has its name from its class.
const CLASS_ADAPTER = `
  import fs from "node:fs/promises";
  import path from "node:path";

  class Adapter {
    #calls = [];

    get name() {
      return "class-adapter";
    }

    modifyConfig(config) {
      this.#calls.push("modifyConfig");
      return config;
    }

    async onBuildComplete(context) {
      this.#calls.push("onBuildComplete");
      await fs.writeFile(
        path.join(context.projectDir, "calls"),
        this.#calls.join(" "),
      );
    }
  }

  export default new Adapter();
`;

const FROZEN_ADAPTER = `
  export default Object.freeze({
    name: "frozen-adapter",
    onBuildComplete: () => Promise.reject(new Error("the frozen hook ran")),
  });
`;

const FAILING_ADAPTER = `
  export default {
    onBuildComplete: () => Promise.reject(new Error("deploy failed")),
  };
`;

const moduleOf = (source: string): InnerModule => ({
  file: "adapter.mjs",
  source,
  specifier: "./adapter.mjs",
});

// Loads the adapter for a project that has `inner` as its own adapter.
const wrapProject = async (inner: InnerModule): Promise<WrappedProject> => {
  const projectDir = await makeTempDir();
  const file = path.join(projectDir, inner.file);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, inner.source);
  const adapter = await loadAdapter({
    [INNER_ADAPTER_VARIABLE]: inner.specifier,
    [PROJECT_DIR_VARIABLE]: projectDir,
    [SNAPSHOT_FILE_VARIABLE]: path.join(projectDir, SNAPSHOT_NAME),
  });
  return {
    adapter,
    context: {
      config: {},
      distDir: path.join(projectDir, ".next"),
      outputs: buildOf({ appPages: functionsOf("/") }).outputs,
      projectDir,
    },
    projectDir,
  };
};

describe("loadAdapter around another adapter", () => {
  it("keeps the name and the hooks of that adapter", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(COPYING_ADAPTER));

    expect(adapter["name"]).toBe("copying-adapter");
    expect(adapter["modifyConfig"]).toBeTypeOf("function");
  });

  it("records the routes and then runs the hook of that adapter", async () => {
    expect.hasAssertions();

    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(COPYING_ADAPTER),
    );
    await adapter.onBuildComplete(context);

    await expect(
      fs.readFile(path.join(projectDir, "seen-by-inner-adapter"), "utf8"),
    ).resolves.toBe(HOME_PAGE_SNAPSHOT);
  });

  it("fails the build when the hook of that adapter fails", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(moduleOf(FAILING_ADAPTER));

    await expect(adapter.onBuildComplete(context)).rejects.toThrow(
      "deploy failed",
    );
  });

  it("fails to load when that adapter cannot be found", async () => {
    expect.hasAssertions();

    const inner = { ...moduleOf(COPYING_ADAPTER), specifier: "./missing.mjs" };

    await expect(wrapProject(inner)).rejects.toThrow("Cannot find module");
  });
});

describe("loadAdapter around an adapter that is more than a plain object", () => {
  it("runs the hooks of an instance of a class as that instance", async () => {
    expect.hasAssertions();

    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(CLASS_ADAPTER),
    );
    const config = { reactStrictMode: true };
    const { modifyConfig } = adapter;
    assert(typeof modifyConfig === "function");
    // Next.js calls a hook as a method of the adapter it loaded.
    const modified: unknown = Reflect.apply(modifyConfig, adapter, [config]);
    await adapter.onBuildComplete(context);

    expect(adapter["name"]).toBe("class-adapter");
    expect(modified).toBe(config);
    await expect(
      fs.readFile(path.join(projectDir, "calls"), "utf8"),
    ).resolves.toBe("modifyConfig onBuildComplete");
  });

  it("wraps an adapter that is frozen", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(moduleOf(FROZEN_ADAPTER));

    expect(adapter["name"]).toBe("frozen-adapter");
    await expect(adapter.onBuildComplete(context)).rejects.toThrow(
      "the frozen hook ran",
    );
  });
});

describe("loadAdapter module formats", () => {
  it.each<DescribedModule>([
    {
      file: "adapter.cjs",
      format: "a CommonJS module",
      source: 'module.exports = { name: "inner" };',
      specifier: "./adapter.cjs",
    },
    {
      file: "adapter.mjs",
      format: "named exports",
      source: 'export const name = "inner";',
      specifier: "./adapter.mjs",
    },
    {
      file: "node_modules/inner-adapter/index.js",
      format: "a package of the project",
      source: 'module.exports = { name: "inner" };',
      specifier: "inner-adapter",
    },
  ])("loads an adapter written as $format", async (inner) => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(inner);

    expect(adapter["name"]).toBe("inner");
  });

  it("ignores a module that exports no adapter", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf("export default 42;"));

    expect(adapter["name"]).toBe("next-routes-lockfile");
  });
});
