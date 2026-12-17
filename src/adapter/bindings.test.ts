import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  INNER_ADAPTER_VARIABLE,
} from "../shared/environment.js";
import {
  NOWHERE,
  contextOf,
  moduleOf,
  writeProject,
} from "./wrapped-project.fixtures.js";
import { bindingsOf, registerAdapter, selectedAdapter } from "./bindings.js";
import { describe, expect, it, vi } from "vitest";
import { env } from "node:process";
import { loadAdapter } from "./create-adapter.js";
import { modifyThrough } from "./handoff.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

const PRIMARY = "./adapter.mjs";
const OTHER = "./other.mjs";
const ENTRY = path.resolve("another", "dist", "adapter.js");
const FALLBACK = `${path.dirname(ENTRY)}${path.sep}adapter${path.sep}..${path.sep}adapter.js`;
const start = (): void => {
  vi.stubEnv(BINDINGS_VARIABLE, "");
  vi.stubEnv(ADAPTER_PATH_VARIABLE, FALLBACK);
  vi.stubEnv(INNER_ADAPTER_VARIABLE, "./default.mjs");
};

describe(registerAdapter, () => {
  it("keeps the original adapter for either candidate and repeated wrapping", () => {
    expect.hasAssertions();

    start();
    const first = registerAdapter(PRIMARY);
    const second = registerAdapter(OTHER);

    expect(path.resolve(first)).toBe(ENTRY);
    expect(path.resolve(second)).toBe(ENTRY);
    expect(first).not.toBe(second);
    expect(first).not.toBe(FALLBACK);
  });

  it("uses the adapter which was selected, including an explicit path read", () => {
    expect.hasAssertions();

    start();
    const first = registerAdapter(PRIMARY);
    const second = registerAdapter(OTHER);

    expect(registerAdapter(PRIMARY)).toBe(first);
    expect(registerAdapter(second)).toBe(second);
    expect(bindingsOf(env)).toStrictEqual([PRIMARY, OTHER]);
    expect(selectedAdapter(env, first)).toBe(PRIMARY);
    expect(selectedAdapter(env, second)).toBe(OTHER);
  });

  it("distinguishes the default recorder path from normalization", () => {
    expect.hasAssertions();

    start();
    registerAdapter(PRIMARY);

    expect(selectedAdapter(env, FALLBACK)).toBe("./default.mjs");
    expect(() => selectedAdapter(env, ENTRY)).toThrow(
      new Error(
        "The selected adapter cannot be identified. Wrap the final exported config with `withRoutesLockfile`. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run `./node_modules/.bin/next-routes-lockfile check`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run `yarn next-routes-lockfile check` if no script has that name.",
      ),
    );
  });

  it("defaults to the recording module in this copy of the package", () => {
    expect.hasAssertions();

    vi.stubEnv(BINDINGS_VARIABLE, "");
    const chosen = registerAdapter(PRIMARY);

    expect(path.resolve(chosen)).toBe(ADAPTER_PATH);
    expect(selectedAdapter(env, chosen)).toBe(PRIMARY);
  });

  it.each(["false", "[42]", "[{},1]", '["ok",1]'])(
    "refuses a corrupt adapter list of %s",
    (list) => {
      expect.hasAssertions();

      expect(() => bindingsOf({ [BINDINGS_VARIABLE]: list })).toThrow(
        "cannot be identified",
      );
    },
  );
});

const WIDTH = 32;
const SECOND_PADDING = 31;
const THIRD_PADDING = 30;
const CURRENT = `.${path.sep}`;
const EMPTY = path.sep + path.sep;

describe("the absolute path retained by the Next.js loader", () => {
  it("uses fixed-width configuration identities with a distinct environment path", () => {
    expect.hasAssertions();

    start();
    const prefix = path.dirname(ENTRY) + path.sep;
    const first = registerAdapter(PRIMARY);
    const second = registerAdapter(OTHER);
    const third = registerAdapter("./third.mjs");

    expect(first).toBe(`${prefix}${CURRENT.repeat(WIDTH)}adapter.js`);
    expect(second).toBe(
      `${prefix}${CURRENT.repeat(SECOND_PADDING)}${EMPTY}adapter.js`,
    );
    expect(third).toBe(
      `${prefix}${CURRENT.repeat(THIRD_PADDING)}${EMPTY}${CURRENT}adapter.js`,
    );
    expect(selectedAdapter(env, third)).toBe("./third.mjs");
  });

  it("never retargets a shortened path to another adapter", () => {
    expect.hasAssertions();

    start();
    const first = registerAdapter(PRIMARY);
    const second = registerAdapter(OTHER);

    expect(() => selectedAdapter(env, first.replace(CURRENT, ""))).toThrow(
      "cannot be identified",
    );
    expect(() => selectedAdapter(env, second.replace(EMPTY, path.sep))).toThrow(
      "cannot be identified",
    );

    vi.stubEnv(ADAPTER_PATH_VARIABLE, ENTRY);

    expect(() => selectedAdapter(env, path.resolve(second))).toThrow(
      "cannot be identified",
    );
  });
});

describe("recorder paths read by a later plugin", () => {
  it("rejects a normalized recorder path even through another wrapper", () => {
    expect.hasAssertions();

    start();
    const first = registerAdapter(PRIMARY);

    expect(() => registerAdapter(path.normalize(first))).toThrow(
      "cannot be identified",
    );
    expect(registerAdapter(FALLBACK)).toBe(FALLBACK);
    expect(selectedAdapter(env, registerAdapter(FALLBACK))).toBe(
      "./default.mjs",
    );
    expect(bindingsOf(env)).toStrictEqual([PRIMARY]);
  });

  it("refuses a config whose bindings went missing", () => {
    expect.hasAssertions();

    start();
    const first = registerAdapter(PRIMARY);
    vi.stubEnv(BINDINGS_VARIABLE, "");

    expect(() => selectedAdapter(env, first)).toThrow("cannot be identified");
  });
});

const MODIFIER = `export default {
  modifyConfig(config){config.changed=config.adapterPath;return config;},
  onBuildComplete({config}){config.finished=config.adapterPath;}
};`;

describe("the configuration actually selected by Next.js", () => {
  it("selects just the exported target and reuses it at completion", async () => {
    expect.hasAssertions();

    start();
    const cwd = await writeProject(moduleOf(MODIFIER));
    const config = { adapterPath: registerAdapter(PRIMARY) };
    registerAdapter(OTHER);
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });
    const own = config.adapterPath;

    await expect(modifyThrough(adapter, config)).resolves.toBe(config);
    await expect(
      adapter.onBuildComplete({ ...contextOf(cwd), config }),
    ).resolves.toBeUndefined();
    expect(config).toStrictEqual({
      adapterPath: own,
      changed: PRIMARY,
      finished: PRIMARY,
    });
  });

  it("uses a target without a configuration hook", async () => {
    expect.hasAssertions();

    start();
    const cwd = await writeProject(moduleOf("export default {};"));
    const config = { adapterPath: registerAdapter(PRIMARY) };
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });

    await expect(modifyThrough(adapter, config)).resolves.toBe(config);
    await expect(
      adapter.onBuildComplete({ ...contextOf(cwd), config }),
    ).resolves.toBeUndefined();
  });

  it("never guesses an adapter when a hook returned no config", async () => {
    expect.hasAssertions();

    start();
    const cwd = await writeProject(
      moduleOf("export default {modifyConfig(){}};"),
    );
    const config = { adapterPath: registerAdapter(PRIMARY) };
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });

    await expect(modifyThrough(adapter, config)).resolves.toBeUndefined();
    await expect(
      adapter.onBuildComplete({ ...contextOf(cwd), config }),
    ).rejects.toThrow(
      new Error(
        "No matching configuration for this build. The recorder cannot select the original adapter. Wrap the final exported config with `withRoutesLockfile`. In the app folder, make sure the same verified CLI version or archive is installed locally. Then run `./node_modules/.bin/next-routes-lockfile check`. If that file is absent, use your package manager to run the same verified installation. With Yarn, run `yarn next-routes-lockfile check` if no script has that name.",
      ),
    );
  });
});

describe("adapter reuse across projects", () => {
  it("can see a wrapper registered after an earlier unwrapped project", async () => {
    expect.hasAssertions();

    start();
    vi.stubEnv(INNER_ADAPTER_VARIABLE, "");
    const cwd = await writeProject(moduleOf(MODIFIER));
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });
    const plain = { adapterPath: FALLBACK };

    await expect(modifyThrough(adapter, plain)).resolves.toBe(plain);
    await expect(
      modifyThrough(adapter, { adapterPath: registerAdapter(PRIMARY) }),
    ).resolves.toMatchObject({ changed: PRIMARY });
  });

  it("resolves a registered target in a wrapper-only environment", async () => {
    expect.hasAssertions();

    vi.stubEnv(BINDINGS_VARIABLE, "");
    const cwd = await writeProject(moduleOf(MODIFIER));
    const adapterPath = registerAdapter(PRIMARY);
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });

    await expect(
      modifyThrough(adapter, { adapterPath }),
    ).resolves.toMatchObject({ changed: PRIMARY });
  });
});

describe("copies of a modified configuration", () => {
  it("keeps the selection across a descriptor-preserving Next.js copy", async () => {
    expect.hasAssertions();

    start();
    const cwd = await writeProject(moduleOf(MODIFIER));
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });
    const config = { adapterPath: registerAdapter(PRIMARY) };
    await modifyThrough(adapter, config);
    await modifyThrough(adapter, config);
    const copy = Object.defineProperties(
      {},
      Object.getOwnPropertyDescriptors(config),
    );

    await adapter.onBuildComplete({ ...contextOf(cwd), config: copy });

    expect([copy, { ...config }]).toStrictEqual([
      { adapterPath: config.adapterPath, changed: PRIMARY, finished: PRIMARY },
      { adapterPath: config.adapterPath, changed: PRIMARY },
    ]);
  });

  it("leaves a non-extensible result alone", async () => {
    expect.hasAssertions();

    start();
    const cwd = await writeProject(moduleOf("export default {};"));
    const adapter = await loadAdapter(env, { ...NOWHERE, cwd });
    const config = Object.freeze({ adapterPath: registerAdapter(PRIMARY) });
    const result = await modifyThrough(adapter, config);

    expect(result).not.toBe(config);
    expect(result).toStrictEqual(config);
    expect(Reflect.ownKeys(config)).toStrictEqual(["adapterPath"]);
  });
});
