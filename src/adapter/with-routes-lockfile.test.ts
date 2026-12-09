import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import { env } from "node:process";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

vi.setConfig({ testTimeout: 1000 });

interface Config {
  readonly adapterPath?: string;
  readonly experimental?: {
    readonly adapterPath?: string;
    readonly typedEnv?: boolean;
  };
  readonly reactStrictMode: boolean;
}

const WITH_ADAPTER: Config = {
  adapterPath: "/deploy/adapter.js",
  reactStrictMode: true,
};
const WITHOUT_ADAPTER: Config = { reactStrictMode: true };

interface Extra {
  readonly strict: boolean;
}

const giveConfig = (): Config => WITH_ADAPTER;

// Sets what a run of the command line sets. The other adapter is stubbed so
// that what the function writes there is undone after the test.
const startRun = (): void => {
  vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
  vi.stubEnv(INNER_ADAPTER_VARIABLE, "");
};

describe(withRoutesLockfile, () => {
  it("returns the config as it is in an ordinary build", () => {
    expect.hasAssertions();

    expect(withRoutesLockfile(WITH_ADAPTER)).toBe(WITH_ADAPTER);
    expect(env[INNER_ADAPTER_VARIABLE]).toBeUndefined();
  });

  it("takes an empty variable of a run for an ordinary build, as the adapter does", () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "");

    expect(withRoutesLockfile(WITH_ADAPTER)).toBe(WITH_ADAPTER);
  });

  it("returns a config without an adapter as it is", () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");

    expect(withRoutesLockfile(WITHOUT_ADAPTER)).toBe(WITHOUT_ADAPTER);
    expect(env[INNER_ADAPTER_VARIABLE]).toBeUndefined();
  });

  it("leaves an adapter that is not a path to Next.js, which refuses it", () => {
    expect.hasAssertions();

    startRun();
    const config = { adapterPath: true, reactStrictMode: true };

    expect(withRoutesLockfile(config)).toBe(config);
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("");
  });

  it("puts its adapter in front of the config's adapter during a run", () => {
    expect.hasAssertions();

    startRun();

    expect(withRoutesLockfile(WITH_ADAPTER)).toStrictEqual({
      adapterPath: ADAPTER_PATH,
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("/deploy/adapter.js");
  });
});

describe("withRoutesLockfile and an adapter under `experimental`", () => {
  it("replaces the adapter there too, where Next.js reads it first", () => {
    expect.hasAssertions();

    startRun();
    const config: Config = {
      adapterPath: "/deploy/adapter.js",
      experimental: { adapterPath: "/deploy/old-adapter.js", typedEnv: true },
      reactStrictMode: true,
    };

    expect(withRoutesLockfile(config)).toStrictEqual({
      adapterPath: ADAPTER_PATH,
      experimental: { adapterPath: ADAPTER_PATH, typedEnv: true },
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("/deploy/old-adapter.js");
  });

  it("leaves other experimental options as they are", () => {
    expect.hasAssertions();

    startRun();
    const experimental = { typedEnv: true };
    const wrapped = withRoutesLockfile({ ...WITH_ADAPTER, experimental });

    expect(wrapped).toStrictEqual({
      adapterPath: ADAPTER_PATH,
      experimental,
      reactStrictMode: true,
    });
    expect(wrapped.experimental).toBe(experimental);
  });

  it("returns a config with no adapter in either place as it is", () => {
    expect.hasAssertions();

    startRun();
    const config: Config = { ...WITHOUT_ADAPTER, experimental: {} };

    expect(withRoutesLockfile(config)).toBe(config);
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("");
  });
});

describe("withRoutesLockfile and a config that is a promise", () => {
  it("returns the promise as it is in an ordinary build", () => {
    expect.hasAssertions();

    const promised = Promise.resolve(WITH_ADAPTER);

    expect(withRoutesLockfile(promised)).toBe(promised);
  });

  it("wraps the config that the promise resolves to during a run", async () => {
    expect.hasAssertions();

    startRun();
    const config = withRoutesLockfile(Promise.resolve(WITH_ADAPTER));

    await expect(config).resolves.toStrictEqual({
      adapterPath: ADAPTER_PATH,
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("/deploy/adapter.js");
  });
});

describe("withRoutesLockfile and a config that is a function", () => {
  it("returns the function as it is in an ordinary build", () => {
    expect.hasAssertions();

    expect(withRoutesLockfile(giveConfig)).toBe(giveConfig);
  });

  it("wraps the config that the function returns during a run", async () => {
    expect.hasAssertions();

    startRun();
    const config = withRoutesLockfile(giveConfig);

    await expect(config()).resolves.toStrictEqual({
      adapterPath: ADAPTER_PATH,
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("/deploy/adapter.js");
  });

  it("waits for a config that the function resolves to", async () => {
    expect.hasAssertions();

    startRun();
    const config = withRoutesLockfile(async (): Promise<Config> => {
      await Promise.resolve();
      return WITH_ADAPTER;
    });

    await expect(config()).resolves.toHaveProperty("adapterPath", ADAPTER_PATH);
  });

  it("calls the function with what Next.js calls it with", async () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
    const source = vi.fn<(phase: string, extra: Extra) => Config>(
      () => WITHOUT_ADAPTER,
    );
    await withRoutesLockfile(source)("phase-production-build", {
      strict: true,
    });

    expect(source).toHaveBeenCalledWith("phase-production-build", {
      strict: true,
    });
  });
});
