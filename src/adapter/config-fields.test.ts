import {
  ADAPTER_PATH,
  ADAPTER_PATH_VARIABLE,
  BINDINGS_VARIABLE,
  INNER_ADAPTER_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
  recorderPath,
} from "../shared/environment.js";
import { describe, expect, it, vi } from "vitest";
import { env } from "node:process";
import { selectedAdapter } from "./bindings.js";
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

const unused = (): never => {
  throw new Error("unused getter");
};

describe("hidden plugin fields", () => {
  it.each([true, false])(
    "does not read a hidden getter with configurable=%s",
    (configurable) => {
      expect.hasAssertions();

      start();
      const config = Object.defineProperty({}, "adapterPath", {
        configurable,
        get: unused,
      });
      const result = withRoutesLockfile(config);

      expect(Object.keys(result)).toStrictEqual([]);
      expect(
        Reflect.getOwnPropertyDescriptor(result, "adapterPath")?.configurable,
      ).toBe(true);
      expect((): unknown => Reflect.get(result, "adapterPath")).toThrow(
        "unused getter",
      );
    },
  );

  it("wraps a hidden legacy path only on request, leaving the visible adapter active", () => {
    expect.hasAssertions();

    start();
    const experimental = { adapterPath: SECONDARY };
    const config = Object.defineProperty(
      { adapterPath: PRIMARY },
      "experimental",
      { get: () => experimental },
    );
    const result = withRoutesLockfile(config);

    expect(Object.keys(result)).toStrictEqual(["adapterPath"]);
    expect(selectedAdapter(env, result.adapterPath)).toBe(PRIMARY);
    expect(experimental.adapterPath).toBe(SECONDARY);
    expect(Reflect.get(result, "experimental")).toBe(experimental);
    expect(selectedAdapter(env, experimental.adapterPath)).toBe(SECONDARY);
  });
});

describe("options computed from configuration fields", () => {
  it("keeps the nested path in the receiver of a sibling getter", () => {
    expect.hasAssertions();

    start();
    const source = {
      experimental: { adapterPath: PRIMARY },
      get poweredByHeader(): boolean {
        return this.experimental.adapterPath !== PRIMARY;
      },
    };
    const result = withRoutesLockfile(source);

    expect(result.poweredByHeader).toBe(false);
    expect(source.experimental.adapterPath).toBe(PRIMARY);
    expect(selectedAdapter(env, result.experimental.adapterPath)).toBe(PRIMARY);
  });

  it("keeps the original getter receiver for computed options", () => {
    expect.hasAssertions();

    start();
    const source = {
      adapterPath: PRIMARY,
      get poweredByHeader(): boolean {
        return this.adapterPath !== PRIMARY;
      },
    };
    const result = withRoutesLockfile(source);

    expect(result.poweredByHeader).toBe(false);
    expect(source.adapterPath).toBe(PRIMARY);
    expect(result.adapterPath).not.toBe(PRIMARY);
  });

  it("does not lose hidden data on a frozen config", () => {
    expect.hasAssertions();

    start();
    const config = Object.defineProperty(
      { adapterPath: PRIMARY },
      "poweredByHeader",
      { value: false },
    );
    const result = withRoutesLockfile(Object.freeze(config));

    expect(Reflect.get(result, "poweredByHeader")).toBe(false);
    expect(Object.keys(result)).toStrictEqual(["adapterPath"]);
  });
});

describe("plugin objects and factories", () => {
  it("retains a visible field shadowing an inherited getter", () => {
    expect.hasAssertions();

    start();
    const source = { adapterPath: PRIMARY };
    Reflect.setPrototypeOf(
      source,
      Object.defineProperty({}, "adapterPath", { get: unused }),
    );
    const result = withRoutesLockfile(source);

    expect(selectedAdapter(env, result.adapterPath)).toBe(PRIMARY);
  });

  it("wraps a configuration without a prototype", () => {
    expect.hasAssertions();

    start();
    const source = { adapterPath: PRIMARY };
    Reflect.setPrototypeOf(source, Reflect.getPrototypeOf(Object.prototype));

    expect(selectedAdapter(env, withRoutesLockfile(source).adapterPath)).toBe(
      PRIMARY,
    );
  });

  it("does not invoke or drop non-enumerable factory metadata", () => {
    expect.hasAssertions();

    start();
    const source = Object.defineProperties(() => ({ adapterPath: PRIMARY }), {
      computed: { get: unused },
      provider: { value: "cdn" },
    });
    const result = withRoutesLockfile(source);

    expect(Reflect.get(result, "provider")).toBe("cdn");
    expect((): unknown => Reflect.get(result, "computed")).toThrow(
      "unused getter",
    );
    expect(selectedAdapter(env, result().adapterPath)).toBe(PRIMARY);
  });
});

describe("configuration fields supplied by plugins", () => {
  it("invokes a hidden getter once with the native accessor arguments", () => {
    expect.hasAssertions();

    start();
    const read = vi.fn<() => string>().mockReturnValue(PRIMARY);
    const config = Object.defineProperty({}, "adapterPath", { get: read });
    const result = withRoutesLockfile(config);

    expect(read).not.toHaveBeenCalled();
    expect(selectedAdapter(env, Reflect.get(result, "adapterPath"))).toBe(
      PRIMARY,
    );
    expect(read).toHaveBeenCalledExactlyOnceWith();
  });

  it("retains a path returned by a getter that removes itself", () => {
    expect.hasAssertions();

    start();
    const config = {};
    Object.defineProperty(config, "adapterPath", {
      configurable: true,
      enumerable: true,
      get() {
        Reflect.deleteProperty(config, "adapterPath");
        return PRIMARY;
      },
    });
    const result = withRoutesLockfile(config);

    expect(Object.keys(result)).toStrictEqual(["adapterPath"]);
    expect(selectedAdapter(env, Reflect.get(result, "adapterPath"))).toBe(
      PRIMARY,
    );
  });

  it("preserves invalid option values for Next.js to validate", () => {
    expect.hasAssertions();

    start();
    const config = withRoutesLockfile({
      adapterPath: true,
      experimental: false,
    });

    expect(config).toStrictEqual({ adapterPath: true, experimental: false });
    expect(env[BINDINGS_VARIABLE]).toBe("");
  });
});

class PrivateConfig {
  readonly #state = PRIMARY;
  public readonly adapterPath: string = PRIMARY;
  public label(): string {
    return this.#state;
  }
}

describe("plugin instances and factory metadata", () => {
  it("selects the visible modern path if a legacy class field is hidden", () => {
    expect.hasAssertions();

    start();
    const experimental = Object.defineProperty(
      new PrivateConfig(),
      "adapterPath",
      { enumerable: false, value: SECONDARY },
    );
    const result = withRoutesLockfile({ adapterPath: PRIMARY, experimental });

    expect(selectedAdapter(env, result.adapterPath)).toBe(PRIMARY);
    expect(selectedAdapter(env, result.experimental.adapterPath)).toBe(
      SECONDARY,
    );
  });

  it("keeps a private receiver through parent and class getters", () => {
    expect.hasAssertions();

    start();
    const experimental = Object.defineProperty(new PrivateConfig(), "own", {
      get: unused,
    });
    const result = withRoutesLockfile({
      experimental,
      get poweredByHeader(): boolean {
        return false;
      },
    });

    expect(result.experimental.label()).toBe(PRIMARY);
    expect(selectedAdapter(env, result.experimental.adapterPath)).toBe(PRIMARY);
  });

  it("preserves the factory's prototype and its own getter receiver", () => {
    expect.hasAssertions();

    start();
    const config = { adapterPath: PRIMARY };
    const factory = (): object => config;
    Object.defineProperty(factory, "owner", {
      get() {
        return this === factory;
      },
    });
    Reflect.setPrototypeOf(factory, { provider: "cdn" });
    const result = withRoutesLockfile(factory);

    expect(Reflect.get(result, "owner")).toBe(true);
    expect(Reflect.get(result, "provider")).toBe("cdn");
  });
});
