import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { env } from "node:process";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const DEPLOY_ADAPTER = "/deploy/adapter.js";

// A config that a plugin built from a class, with a method that a plugin
// applied later may call.
class PluginConfig {
  public readonly adapterPath: string = DEPLOY_ADAPTER;

  public buildDirectory(): string {
    return `${this.adapterPath} build`;
  }
}

// A config with a field named `then` that holds no function, as a config
// put together from data may have.
const configWithThen = (): object => {
  const config = { adapterPath: DEPLOY_ADAPTER };
  Reflect.set(config, "then", false);
  return config;
};

// Sets what a run of the command line sets. The other adapter is stubbed so
// that what the function writes there is undone after the test.
const startRun = (): void => {
  vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
  vi.stubEnv(INNER_ADAPTER_VARIABLE, "");
};

describe("withRoutesLockfile and configs that plugins share", () => {
  it("wraps the adapter once when the app and a plugin both wrap the config", () => {
    expect.hasAssertions();

    startRun();
    const config = { adapterPath: DEPLOY_ADAPTER, reactStrictMode: true };
    const wrapped = withRoutesLockfile(withRoutesLockfile(config));

    expect(wrapped).toStrictEqual({
      adapterPath: ADAPTER_PATH,
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe(DEPLOY_ADAPTER);
  });

  it("keeps the methods of a config built from a class", () => {
    expect.hasAssertions();

    startRun();
    const wrapped = withRoutesLockfile(new PluginConfig());

    expect(wrapped).toBeInstanceOf(PluginConfig);
    expect(wrapped.buildDirectory()).toBe(`${ADAPTER_PATH} build`);
    expect(env[INNER_ADAPTER_VARIABLE]).toBe(DEPLOY_ADAPTER);
  });

  it("takes a config whose `then` cannot be called for a config, as Next.js does", () => {
    expect.hasAssertions();

    startRun();
    const wrapped = withRoutesLockfile(configWithThen());

    expect(wrapped).not.toBeInstanceOf(Promise);
    expect(Reflect.get(wrapped, "adapterPath")).toBe(ADAPTER_PATH);
    expect(Reflect.get(wrapped, "then")).toBe(false);
  });
});

describe("withRoutesLockfile types", () => {
  it("types an adapter path as any string, as a run replaces it", () => {
    expect.hasAssertions();

    startRun();
    const config = {
      adapterPath: DEPLOY_ADAPTER,
      experimental: { adapterPath: DEPLOY_ADAPTER },
    } as const;
    const wrapped = withRoutesLockfile(config);

    expectTypeOf(wrapped.adapterPath).toEqualTypeOf<string>();
    expectTypeOf(wrapped.experimental.adapterPath).toEqualTypeOf<string>();

    expect(wrapped.adapterPath).toBe(ADAPTER_PATH);
  });
});
