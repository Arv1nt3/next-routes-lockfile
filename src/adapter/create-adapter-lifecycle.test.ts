import {
  NOWHERE,
  contextOf,
  moduleOf,
  runOf,
  wrapProject,
  writeProject,
} from "./wrapped-project.fixtures.js";
import { OWN_PATH, handingTo, modifyThrough } from "./handoff.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { BINDINGS_VARIABLE } from "../shared/environment.js";
import { env } from "node:process";
import fs from "node:fs/promises";
import { loadAdapter } from "./create-adapter.js";
import path from "node:path";
import { registerAdapter } from "./bindings.js";

vi.setConfig({ testTimeout: 5000 });

const REJECTING = `export default {
 modifyConfig(){ throw new Error("modify failed") },
 onBuildComplete(){ throw new Error("finish failed") }
};`;
const OBSERVING = `export default {
 modifyConfig(config){ return {...config, paths:[config.adapterPath,config.experimental.adapterPath]} },
 onBuildComplete({config}){config.seen=[config.adapterPath,config.experimental.adapterPath]}
};`;

describe("the configuration shown to the project adapter", () => {
  it("restores both paths on a rejected config and completion", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(moduleOf(REJECTING));
    const config = {
      adapterPath: OWN_PATH,
      experimental: { adapterPath: OWN_PATH },
    };
    const original = structuredClone(config);

    await expect(modifyThrough(adapter, config)).rejects.toThrow(
      "modify failed",
    );
    await expect(
      adapter.onBuildComplete({ ...context, config }),
    ).rejects.toThrow("finish failed");
    expect(config).toStrictEqual(original);
  });

  it("shows both legacy and modern paths at each hook", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(moduleOf(OBSERVING));
    const config = {
      adapterPath: OWN_PATH,
      experimental: { adapterPath: OWN_PATH },
    };
    const expected = ["./adapter.mjs", "./adapter.mjs"];

    await expect(modifyThrough(adapter, config)).resolves.toMatchObject({
      paths: expected,
    });

    await adapter.onBuildComplete({ ...context, config });

    expect(config).toStrictEqual({
      adapterPath: OWN_PATH,
      experimental: { adapterPath: OWN_PATH },
      seen: expected,
    });
  });

  it("restores a config even if the hook returns nothing", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(
      moduleOf("export default {modifyConfig(){}};"),
    );
    const config = { adapterPath: OWN_PATH };

    await expect(modifyThrough(adapter, config)).resolves.toBeUndefined();
    expect(config).toStrictEqual({ adapterPath: OWN_PATH });
  });
});

const phaseAdapter = async (dir: string): Promise<void> => {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, "adapter.mjs"),
    `export default {name:"${path.basename(dir)}"};`,
  );
};

describe("the adapter Next.js resolves only at build completion", () => {
  it("can be created after the config hook returns", async () => {
    expect.hasAssertions();

    const { adapter, context, projectDir } = await wrapProject(
      moduleOf(handingTo("./later.mjs")),
    );
    await modifyThrough(adapter, { adapterPath: OWN_PATH });
    await fs.writeFile(
      path.join(projectDir, "later.mjs"),
      'export default {name:"late"};',
    );
    await adapter.onBuildComplete(context);

    expect(adapter.name).toBe("late");
  });

  it("does not resolve a false completion value as a module", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(
      moduleOf("export default {modifyConfig(){return {adapterPath:false}}};"),
    );

    await expect(
      modifyThrough(adapter, { adapterPath: OWN_PATH }),
    ).resolves.toStrictEqual({ adapterPath: OWN_PATH });
    await expect(adapter.onBuildComplete(context)).resolves.toBeUndefined();
  });

  it("can have an empty name to cancel completion", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(moduleOf(handingTo("")));
    const config = { adapterPath: OWN_PATH };

    await expect(modifyThrough(adapter, config)).resolves.toStrictEqual(config);

    await adapter.onBuildComplete(context);

    expect(adapter.name).toBe("next-routes-lockfile");
  });

  it("comes from the completion module even without a config hook", async () => {
    expect.hasAssertions();

    const cwd = await writeProject(moduleOf(""));
    const dist = path.join(cwd, "node_modules", "next", "dist");
    const server = path.join(dist, "server");
    const end = path.join(dist, "build", "adapter");
    await Promise.all([phaseAdapter(server), phaseAdapter(end)]);
    const adapter = await loadAdapter(runOf(cwd, "./adapter.mjs"), {
      ...NOWHERE,
      cwd,
      loaded: [path.join(server, "config.js")],
    });

    expect(adapter.name).toBe("server");

    await adapter.onBuildComplete(contextOf(cwd));

    expect(adapter.name).toBe("adapter");
  });
});

describe("the legacy adapter field during handoff", () => {
  it("restores even a frozen nested configuration after a refusal", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(REJECTING));
    const experimental = Object.freeze({ adapterPath: OWN_PATH });
    const config = { adapterPath: OWN_PATH, experimental };

    await expect(modifyThrough(adapter, config)).rejects.toThrow(
      "modify failed",
    );
    expect(config.experimental).toBe(experimental);
  });

  it("leaves a different legacy field untouched", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(OBSERVING));
    const config = {
      adapterPath: OWN_PATH,
      experimental: { adapterPath: "./another.mjs" },
    };

    await expect(modifyThrough(adapter, config)).resolves.toMatchObject({
      paths: ["./adapter.mjs", "./another.mjs"],
    });
  });

  it("does not add an absent legacy field", async () => {
    expect.hasAssertions();

    const { adapter, context } = await wrapProject(moduleOf(OBSERVING));
    const experimental = { typedEnv: true };

    const config = { basePath: "", experimental };
    await adapter.onBuildComplete({ ...context, config });

    expect(experimental).toStrictEqual({ typedEnv: true });
  });
});

describe("the module selected for a registered config", () => {
  it("loads the configuration hook from Next.js's config module", async () => {
    expect.hasAssertions();

    vi.stubEnv(BINDINGS_VARIABLE, "");
    const cwd = await writeProject(moduleOf(""));
    const server = path.join(cwd, "node_modules", "next", "dist", "server");
    await fs.mkdir(server, { recursive: true });
    await fs.writeFile(
      path.join(server, "adapter.mjs"),
      "export default {modifyConfig(cfg){return {...cfg,modified:true}}};",
    );
    const config = { adapterPath: registerAdapter("./adapter.mjs") };
    const adapter = await loadAdapter(env, {
      ...NOWHERE,
      cwd,
      loaded: [path.join(server, "config.js")],
    });

    await expect(modifyThrough(adapter, config)).resolves.toMatchObject({
      modified: true,
    });
  });
});

describe("an adapter replacing frozen experimental options", () => {
  it("shows a frozen legacy subobject with its own configured path", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(moduleOf(OBSERVING));
    const experimental = Object.freeze({ adapterPath: OWN_PATH });
    const config = { adapterPath: OWN_PATH, experimental };

    await expect(modifyThrough(adapter, config)).resolves.toMatchObject({
      paths: ["./adapter.mjs", "./adapter.mjs"],
    });
    expect(config.experimental).toBe(experimental);
  });

  it("preserves an intentional hook replacement when restoring temporary paths", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(
      moduleOf(
        "export default {modifyConfig(config){config.experimental={typedEnv:true};return config;}};",
      ),
    );
    const config = {
      adapterPath: OWN_PATH,
      experimental: Object.freeze({ adapterPath: OWN_PATH }),
    };

    await expect(modifyThrough(adapter, config)).resolves.toStrictEqual({
      adapterPath: OWN_PATH,
      experimental: { typedEnv: true },
    });
  });
});

describe("legacy options modified by the hook", () => {
  it.each([
    "config.experimental.adapterPath='new';",
    "delete config.experimental.adapterPath;",
  ])("keeps the successful change %s", async (change) => {
    expect.hasAssertions();

    const source = `export default {modifyConfig(config){${change}return config;},onBuildComplete({config}){config.seen=config.experimental.adapterPath;}}`;
    const { adapter, context } = await wrapProject(moduleOf(source));
    const config = {
      adapterPath: OWN_PATH,
      experimental: { adapterPath: OWN_PATH },
    };
    await modifyThrough(adapter, config);
    await adapter.onBuildComplete({ ...context, config });

    expect(Reflect.get(config, "seen")).toBe(
      Reflect.get(config.experimental, "adapterPath"),
    );
    expect(Reflect.get(config, "seen")).not.toBe(OWN_PATH);
  });

  it("restores even an edited legacy field after a rejected modification", async () => {
    expect.hasAssertions();

    const { adapter } = await wrapProject(
      moduleOf(
        'export default {modifyConfig(config){config.experimental.adapterPath="other"; throw new Error("failed");}};',
      ),
    );
    const config = {
      adapterPath: OWN_PATH,
      experimental: { adapterPath: OWN_PATH },
    };

    await expect(modifyThrough(adapter, config)).rejects.toThrow("failed");
    expect(config.experimental.adapterPath).toBe(OWN_PATH);
  });
});
