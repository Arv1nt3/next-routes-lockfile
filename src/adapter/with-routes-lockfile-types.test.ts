import {
  BINDINGS_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { CONFIGURED_PATH } from "./bindings.js";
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
  vi.stubEnv(BINDINGS_VARIABLE, "");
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
      adapterPath: CONFIGURED_PATH,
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

interface Receiver {
  readonly provider: string;
}
const plugin = function plugin(this: Receiver): LiteralConfig {
  return { adapterPath: DEPLOY_ADAPTER };
};
const generic = <Phase extends string>(
  phase: Phase,
): { readonly adapterPath: string; readonly phase: Phase } => ({
  adapterPath: DEPLOY_ADAPTER,
  phase,
});

function configOf(phase: "build"): LiteralConfig;
function configOf(phase: "dev"): Promise<LiteralConfig>;
function configOf(phase: "server"): PromiseLike<LiteralConfig>;
function configOf(phase: string): LiteralConfig | PromiseLike<LiteralConfig> {
  const value: LiteralConfig = { adapterPath: DEPLOY_ADAPTER };
  return phase === "build" ? value : Promise.resolve(value);
}

describe("adapter declarations exposed by a plugin", () => {
  it("retains a generic factory whose return already allows other paths", () => {
    expect.hasAssertions();

    startRun();
    const result = withRoutesLockfile(generic)("build");

    expectTypeOf(result.phase).toEqualTypeOf<"build">();

    expect(result.phase).toBe("build");
  });

  it("keeps an explicit factory receiver for a literal path", () => {
    expect.hasAssertions();

    startRun();
    const wrapped = withRoutesLockfile(plugin);

    expectTypeOf<ThisParameterType<typeof wrapped>>().toEqualTypeOf<Receiver>();

    expect(wrapped.call({ provider: "host" }).adapterPath).toBe(
      CONFIGURED_PATH,
    );
  });

  it("widens each synchronous, promised and thenable call signature", () => {
    expect.hasAssertions();

    startRun();
    const wrapped = withRoutesLockfile(configOf);

    expectTypeOf(wrapped("build").adapterPath).toEqualTypeOf<string>();
    expectTypeOf(wrapped("dev")).toEqualTypeOf<
      Promise<{ readonly adapterPath: string }>
    >();
    expectTypeOf(wrapped("server")).toEqualTypeOf<
      PromiseLike<{ readonly adapterPath: string }>
    >();

    expect(wrapped("build").adapterPath).toBe(CONFIGURED_PATH);
  });

  it("widens adapter paths carried in a string index signature", () => {
    expect.hasAssertions();

    startRun();
    const indexed: Record<string, typeof DEPLOY_ADAPTER> = {
      adapterPath: DEPLOY_ADAPTER,
    };
    const wrapped = withRoutesLockfile(indexed);

    expectTypeOf(wrapped).toEqualTypeOf<Record<string, string>>();

    expect(wrapped["adapterPath"]).toBe(CONFIGURED_PATH);
  });
});
