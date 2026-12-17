import {
  BINDINGS_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import { CONFIGURED_PATH } from "./bindings.js";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const DEPLOY_ADAPTER = "/deploy/adapter.js";

type Settle = (value: unknown) => void;
type Then = (resolve: Settle, reject: Settle) => void;

// A config that is a thenable, an object with a `then` method that is no
// promise. Next.js awaits it as it awaits a promise.
const thenableOf = (then: Then): object => {
  const config = {};
  Reflect.set(config, "then", then);
  return config;
};

// Sets what a run of the command line sets. The other adapter is stubbed so
// that what the function writes there is undone after the test.
const startRun = (): void => {
  vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/tmp/routes.lock");
  vi.stubEnv(BINDINGS_VARIABLE, "");
};

describe("withRoutesLockfile and a config that is a thenable", () => {
  it("takes the config that it gives first, as `await` does, though it throws afterwards", async () => {
    expect.hasAssertions();

    startRun();
    const config = thenableOf((resolve) => {
      resolve({ adapterPath: DEPLOY_ADAPTER });
      throw new Error("Thrown after the config was given.");
    });

    await expect(withRoutesLockfile(config)).resolves.toStrictEqual({
      adapterPath: CONFIGURED_PATH,
    });
  });

  it("calls its `then` once the wrapper has returned, as a promise does", async () => {
    expect.hasAssertions();

    startRun();
    const calls: string[] = [];
    const config = thenableOf((resolve) => {
      calls.push("then");
      resolve({ adapterPath: DEPLOY_ADAPTER });
    });

    const wrapped = withRoutesLockfile(config);
    calls.push("returned");

    await expect(wrapped).resolves.toStrictEqual({
      adapterPath: CONFIGURED_PATH,
    });
    expect(calls).toStrictEqual(["returned", "then"]);
  });

  it("fails with what its `then` throws before it gives a config", async () => {
    expect.hasAssertions();

    startRun();
    const config = thenableOf(() => {
      throw new Error("No config today.");
    });

    await expect(withRoutesLockfile(config)).rejects.toThrow(
      "No config today.",
    );
  });
});
