import {
  BINDINGS_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { CONFIGURED_PATH } from "./bindings.js";
import { env } from "node:process";
import { types } from "node:util";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const DEPLOY_ADAPTER = "/deploy/adapter.js";

// A config that a plugin built from a class, with a method that a plugin
// applied later may call. The method reads a private field, which only the
// object that the class made holds.
class PluginConfig {
  public readonly adapterPath: string = DEPLOY_ADAPTER;
  readonly #directory = "build";

  public buildDirectory(): string {
    return `${this.adapterPath} ${this.#directory}`;
  }
}

const giveConfig = (resolve: (value: object) => void): void => {
  resolve({ adapterPath: DEPLOY_ADAPTER });
};

// A config whose `then` is a function the first time that it is read, and
// nothing afterwards, as a getter may be. Each read goes through a proxy.
const lazyThenable = (): object => {
  let isRead = false;
  return new Proxy(
    {},
    {
      get: (_target, name): unknown => {
        if (name !== "then") {
          return undefined;
        }
        const then = isRead ? undefined : giveConfig;
        isRead = true;
        return then;
      },
    },
  );
};

// A config function, which a promise may resolve to.
const configFunction = (): object => ({ adapterPath: DEPLOY_ADAPTER });

// A function that returns a promise of its config, typed as one that returns
// any thenable.
const thenableFactory = (): PromiseLike<{
  readonly adapterPath: typeof DEPLOY_ADAPTER;
}> => Promise.resolve({ adapterPath: DEPLOY_ADAPTER });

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
  vi.stubEnv(BINDINGS_VARIABLE, "");
};

describe("withRoutesLockfile and configs that plugins share", () => {
  it("wraps the adapter once when the app and a plugin both wrap the config", () => {
    expect.hasAssertions();

    startRun();
    const config = { adapterPath: DEPLOY_ADAPTER, reactStrictMode: true };
    const wrapped = withRoutesLockfile(withRoutesLockfile(config));

    expect(wrapped).toStrictEqual({
      adapterPath: CONFIGURED_PATH,
      reactStrictMode: true,
    });
    expect(env[BINDINGS_VARIABLE]).toBe(JSON.stringify([DEPLOY_ADAPTER]));
  });

  it("keeps a config built from a class, with what only it holds", () => {
    expect.hasAssertions();

    startRun();
    const config = new PluginConfig();
    const wrapped = withRoutesLockfile(config);

    expect(wrapped).toBe(config);
    expect(wrapped.buildDirectory()).toBe(`${CONFIGURED_PATH} build`);
    expect(env[BINDINGS_VARIABLE]).toBe(JSON.stringify([DEPLOY_ADAPTER]));
  });

  it("copies a frozen config, which cannot take the path", () => {
    expect.hasAssertions();

    startRun();
    const config = Object.freeze({ adapterPath: DEPLOY_ADAPTER });
    const wrapped = withRoutesLockfile(config);

    expect(wrapped).toStrictEqual({ adapterPath: CONFIGURED_PATH });
    expect(config.adapterPath).toBe(DEPLOY_ADAPTER);
  });

  it("takes a config whose `then` cannot be called for a config, as Next.js does", () => {
    expect.hasAssertions();

    startRun();
    const wrapped = withRoutesLockfile(configWithThen());

    expect(wrapped).not.toBeInstanceOf(Promise);
    expect(Reflect.get(wrapped, "adapterPath")).toBe(CONFIGURED_PATH);
    expect(Reflect.get(wrapped, "then")).toBe(false);
  });
});

describe("withRoutesLockfile and the forms of a config", () => {
  it("reads the `then` of a config once, as `await` does", async () => {
    expect.hasAssertions();

    startRun();

    await expect(withRoutesLockfile(lazyThenable())).resolves.toStrictEqual({
      adapterPath: CONFIGURED_PATH,
    });
  });

  it("leaves a promise of something other than an object to Next.js", async () => {
    expect.hasAssertions();

    startRun();

    await expect(
      withRoutesLockfile(Promise.resolve(configFunction)),
    ).resolves.toBe(configFunction);
  });

  it("keeps a function `async` or not, as it was", async () => {
    expect.hasAssertions();

    startRun();
    const plain = withRoutesLockfile(() => ({ adapterPath: DEPLOY_ADAPTER }));
    const asynchronous = withRoutesLockfile(async () => {
      await Promise.resolve();
      return { adapterPath: DEPLOY_ADAPTER };
    });

    expect(types.isAsyncFunction(plain)).toBe(false);
    expect(types.isAsyncFunction(asynchronous)).toBe(true);
    await expect(asynchronous()).resolves.toStrictEqual({
      adapterPath: CONFIGURED_PATH,
    });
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

    expect(wrapped.experimental.adapterPath).toBe(CONFIGURED_PATH);
  });

  it("types the adapter path of a function that returns a thenable as any string", async () => {
    expect.hasAssertions();

    startRun();
    const resolved = await withRoutesLockfile(thenableFactory)();

    expectTypeOf(resolved.adapterPath).toEqualTypeOf<string>();

    expect(resolved.adapterPath).toBe(CONFIGURED_PATH);
  });
});
