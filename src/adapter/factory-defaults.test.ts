import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  recorderPath,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import { factoryArguments, selectedAdapter } from "./bindings.js";
import { env } from "node:process";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

vi.setConfig({ testTimeout: 1000 });
const PRIMARY = "./deploy.mjs";
const SECONDARY = "./alternate.mjs";
const RECORDER = recorderPath(ADAPTER_PATH);
const start = (): void => {
  vi.stubEnv(BINDINGS_VARIABLE, "");
  vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "run");
  vi.stubEnv(ADAPTER_PATH_VARIABLE, RECORDER);
  vi.stubEnv(INNER_ADAPTER_VARIABLE, "");
};

interface Defaults {
  readonly defaultConfig: { readonly adapterPath?: string };
}

const fromDefaults = (_phase: string, context: Defaults): object => ({
  ...context.defaultConfig,
  adapterPath: context.defaultConfig.adapterPath ?? PRIMARY,
});

const fromOriginal = async (
  _phase: string,
  context: Defaults,
): Promise<object> => {
  await Promise.resolve();
  return { ...context.defaultConfig };
};

describe("the Next.js defaults given to a configuration factory", () => {
  it("selects the project's fallback when there was no original adapter", () => {
    expect.hasAssertions();

    start();
    const context = { defaultConfig: { adapterPath: RECORDER } };
    const result = withRoutesLockfile(fromDefaults)("build", context);

    expect(selectedAdapter(env, Reflect.get(result, "adapterPath"))).toBe(
      PRIMARY,
    );
    expect(context.defaultConfig.adapterPath).toBe(RECORDER);
  });

  it("preserves the original environment adapter for an asynchronous factory", async () => {
    expect.hasAssertions();

    start();
    vi.stubEnv(INNER_ADAPTER_VARIABLE, SECONDARY);
    const context = { defaultConfig: { adapterPath: RECORDER } };
    const result = await withRoutesLockfile(fromOriginal)("build", context);

    expect(selectedAdapter(env, Reflect.get(result, "adapterPath"))).toBe(
      SECONDARY,
    );
  });

  it("presents the unconfigured default while preserving other arguments", () => {
    expect.hasAssertions();

    start();
    const option = {
      compiler: "next",
      defaultConfig: { adapterPath: RECORDER, typedEnv: true },
    };

    expect(factoryArguments(["build", option, "extra"])).toStrictEqual([
      "build",
      { ...option, defaultConfig: { adapterPath: undefined, typedEnv: true } },
      "extra",
    ]);
  });

  it("refuses an ambiguous recorder marker when the project had no adapter", () => {
    expect.hasAssertions();

    start();

    expect(() => withRoutesLockfile({ adapterPath: RECORDER })).toThrow(
      "cannot be identified",
    );
  });
});

describe("the plugin's other factory arguments", () => {
  it.each([undefined, {}, { defaultConfig: { adapterPath: PRIMARY } }])(
    "does not copy a custom context %j",
    (context: unknown) => {
      expect.hasAssertions();

      start();
      const args = ["build", context];

      expect(factoryArguments(args)).toBe(args);
    },
  );

  it("recognizes the default path of this installation without an explicit environment path", () => {
    expect.hasAssertions();

    start();
    vi.stubEnv(ADAPTER_PATH_VARIABLE, "");

    expect(
      factoryArguments(["build", { defaultConfig: { adapterPath: RECORDER } }]),
    ).toStrictEqual(["build", { defaultConfig: { adapterPath: undefined } }]);
  });
});
