import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const DEPLOY_ADAPTER = "/deploy/adapter.js";

// A config typed with its adapter path as one literal, which a run replaces.
interface LiteralConfig {
  readonly adapterPath: typeof DEPLOY_ADAPTER;
}

// A config that a plugin built from a class with private state and no
// adapter path, which nothing in a run changes.
class StrictConfig {
  readonly #isStrict = true;

  public isStrict(): boolean {
    return this.#isStrict;
  }
}

// A config function that gives its config at once in one phase and a
// promise of it in another.
const configFor = (phase: string): LiteralConfig | Promise<LiteralConfig> => {
  const config: LiteralConfig = { adapterPath: DEPLOY_ADAPTER };
  return phase === "later" ? Promise.resolve(config) : config;
};

// Sets what a run of the command line sets. The other adapter is stubbed so
// that what the function writes there is undone after the test.
const startRun = (): void => {
  vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
  vi.stubEnv(INNER_ADAPTER_VARIABLE, "");
};

describe("withRoutesLockfile types of a config", () => {
  it("types the path of a config that a function gives at once or later as any string", async () => {
    expect.hasAssertions();

    startRun();
    const wrapped = withRoutesLockfile(configFor);
    const promised = wrapped("later");

    expectTypeOf(promised).toEqualTypeOf<
      | { readonly adapterPath: string }
      | Promise<{ readonly adapterPath: string }>
    >();

    await expect(promised).resolves.toStrictEqual({
      adapterPath: ADAPTER_PATH,
    });
  });

  it("keeps the type of a config that has no adapter path to replace", () => {
    expect.hasAssertions();

    startRun();
    const config = new StrictConfig();
    const kept: StrictConfig = withRoutesLockfile(config);

    expectTypeOf(withRoutesLockfile(config)).toEqualTypeOf<StrictConfig>();

    expect(kept).toBe(config);
  });

  it("keeps the type of a config whose adapter path is any string already", () => {
    expect.hasAssertions();

    startRun();
    const config: { adapterPath?: string; distDir: string } = {
      adapterPath: DEPLOY_ADAPTER,
      distDir: "build",
    };

    expectTypeOf(withRoutesLockfile(config)).toEqualTypeOf<typeof config>();

    expect(withRoutesLockfile(config)).toBe(config);
  });
});
