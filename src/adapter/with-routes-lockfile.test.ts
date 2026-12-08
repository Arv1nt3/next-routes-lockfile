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
  readonly reactStrictMode: boolean;
}

const WITH_ADAPTER: Config = {
  adapterPath: "/deploy/adapter.js",
  reactStrictMode: true,
};
const WITHOUT_ADAPTER: Config = { reactStrictMode: true };

describe(withRoutesLockfile, () => {
  it("returns the config as it is in an ordinary build", () => {
    expect.hasAssertions();

    expect(withRoutesLockfile(WITH_ADAPTER)).toBe(WITH_ADAPTER);
    expect(env[INNER_ADAPTER_VARIABLE]).toBeUndefined();
  });

  it("returns a config without an adapter as it is", () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");

    expect(withRoutesLockfile(WITHOUT_ADAPTER)).toBe(WITHOUT_ADAPTER);
    expect(env[INNER_ADAPTER_VARIABLE]).toBeUndefined();
  });

  it("puts its adapter in front of the config's adapter during a run", () => {
    expect.hasAssertions();

    vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
    // Stubbed so that what the function writes is undone after the test.
    vi.stubEnv(INNER_ADAPTER_VARIABLE, "");

    expect(withRoutesLockfile(WITH_ADAPTER)).toStrictEqual({
      adapterPath: ADAPTER_PATH,
      reactStrictMode: true,
    });
    expect(env[INNER_ADAPTER_VARIABLE]).toBe("/deploy/adapter.js");
  });
});
