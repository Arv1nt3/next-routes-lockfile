import {
  ADAPTER_PATH,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "./environment.js";
import { describe, expect, it, vi } from "vitest";
import { env } from "node:process";
import { withRoutesLock } from "./with-routes-lock.js";

vi.setConfig({ testTimeout: 1000 });

interface Config {
  readonly adapterPath?: string;
  readonly reactStrictMode: boolean;
}

const WITH_ADAPTER: Config = {
  adapterPath: "/deploy/adapter.js",
  reactStrictMode: true,
};
const WITHOUT_ADAPTER: Config = { reactStrictMode: true };

describe(withRoutesLock, () => {
  it("returns the config as it is in an ordinary build", () => {
    expect.hasAssertions();

    expect(withRoutesLock(WITH_ADAPTER)).toBe(WITH_ADAPTER);
    expect(env[INNER_ADAPTER_VARIABLE]).toBeUndefined();
  });

  it("returns a config without an adapter as it is", () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");

    expect(withRoutesLock(WITHOUT_ADAPTER)).toBe(WITHOUT_ADAPTER);
    expect(env[INNER_ADAPTER_VARIABLE]).toBeUndefined();
  });

  it("puts its adapter in front of the config's adapter during a run", () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
    // Stubbed so that what the function writes is undone after the test.
    vi.stubEnv(INNER_ADAPTER_VARIABLE, "");

    expect(withRoutesLock(WITH_ADAPTER)).toStrictEqual({
      adapterPath: ADAPTER_PATH,
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("/deploy/adapter.js");
  });
});
