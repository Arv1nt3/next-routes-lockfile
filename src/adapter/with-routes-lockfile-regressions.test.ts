import {
  BINDINGS_VARIABLE,
  SNAPSHOT_FILE_VARIABLE,
} from "../shared/environment.js";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { CONFIGURED_PATH } from "./bindings.js";
import { withRoutesLockfile } from "./with-routes-lockfile.js";

const ORIGINAL = "/deploy/adapter.js";
const ALTERNATIVE = "/deploy/other.js";
const ONCE = 1;
vi.setConfig({ testTimeout: 1000 });

const start = (): void => {
  vi.stubEnv(SNAPSHOT_FILE_VARIABLE, "/app/run");
  vi.stubEnv(BINDINGS_VARIABLE, "");
};

class Hidden {
  readonly #path = ORIGINAL;
  public get adapterPath(): string {
    return this.#path;
  }
  public path(): string {
    return this.#path;
  }
}

describe("withRoutesLockfile and the selected adapter", () => {
  it("binds two different paths independently", () => {
    expect.hasAssertions();

    start();
    const primary = withRoutesLockfile({ adapterPath: ORIGINAL });
    const other = withRoutesLockfile({ adapterPath: ALTERNATIVE });

    expect(primary.adapterPath).not.toBe(other.adapterPath);
    expect(withRoutesLockfile(primary)).toBe(primary);
  });

  it("keeps a path invisible to the spread that Next.js uses", () => {
    expect.hasAssertions();

    start();
    const config = new Hidden();
    const wrapped = withRoutesLockfile(config);

    expect(wrapped).toBe(config);
    expect(wrapped.path()).toBe(ORIGINAL);
    expect(wrapped.adapterPath).toBe(CONFIGURED_PATH);
    expect(
      Reflect.getOwnPropertyDescriptor(wrapped, "adapterPath")?.get,
    ).toBeTypeOf("function");
    expect(Object.keys(wrapped)).toStrictEqual([]);
  });

  it("retains a hidden data field as data when Next.js clones it", () => {
    expect.hasAssertions();

    start();
    const config = Object.defineProperty({}, "adapterPath", {
      configurable: true,
      value: ORIGINAL,
    });
    const wrapped = withRoutesLockfile(config);
    const descriptor = Reflect.getOwnPropertyDescriptor(wrapped, "adapterPath");

    expect(descriptor?.enumerable).toBe(false);
    expect(descriptor?.value).toBe(Reflect.get(wrapped, "adapterPath"));
    expect(descriptor?.value).not.toBe(ORIGINAL);
  });

  it("keeps a hidden own getter invisible in a copy too", () => {
    expect.hasAssertions();

    start();
    const config = Object.defineProperty({}, "adapterPath", {
      get: () => ORIGINAL,
    });
    const wrapped = withRoutesLockfile(config);

    expect(Reflect.get(wrapped, "adapterPath")).not.toBe(ORIGINAL);
    expect(
      Reflect.getOwnPropertyDescriptor(wrapped, "adapterPath")?.get,
    ).toBeTypeOf("function");
    expect(Object.keys(wrapped)).toStrictEqual([]);
  });
});

const rejectThen = (): never => {
  throw new Error("then was read");
};

const rejectOnRead = (config: object, key: string): void => {
  Reflect.defineProperty(config, key, { get: rejectThen });
};

describe("withRoutesLockfile and legacy getters", () => {
  it("reads a legacy adapter path once before replacing its getter", () => {
    expect.hasAssertions();

    start();
    const read = vi
      .fn<() => string>()
      .mockReturnValueOnce(ORIGINAL)
      .mockReturnValue(ALTERNATIVE);
    const experimental = Object.defineProperty({}, "adapterPath", {
      configurable: true,
      enumerable: true,
      get: read,
    });
    const wrapped = withRoutesLockfile({ experimental });

    expect(Reflect.get(wrapped.experimental, "adapterPath")).toBe(
      CONFIGURED_PATH,
    );
    expect(read).toHaveBeenCalledTimes(ONCE);
  });

  it("puts a frozen legacy adapter back under experimental", () => {
    expect.hasAssertions();

    start();
    const experimental = Object.freeze({
      adapterPath: ORIGINAL,
      typedEnv: true,
    });
    const wrapped = withRoutesLockfile({ experimental });

    expect(experimental.adapterPath).toBe(ORIGINAL);
    expect(wrapped).toStrictEqual({
      experimental: { adapterPath: CONFIGURED_PATH, typedEnv: true },
    });
  });

  it("does not promote a hidden experimental getter either", () => {
    expect.hasAssertions();

    start();
    const old = { adapterPath: ORIGINAL };
    const config = Object.defineProperty({}, "experimental", {
      get: () => old,
    });
    const wrapped = withRoutesLockfile(config);

    expect(Object.keys(wrapped)).toStrictEqual([]);
    expect(Reflect.get(wrapped, "experimental")).toBe(old);
    expect(old.adapterPath).not.toBe(ORIGINAL);
  });
});

describe("withRoutesLockfile and the await protocol", () => {
  it("does not consult the then property of a genuine promise", async () => {
    expect.hasAssertions();

    start();
    const config = Promise.resolve({ adapterPath: ORIGINAL });
    rejectOnRead(config, "then");
    const result = await withRoutesLockfile(config);

    expect(result.adapterPath).not.toBe(ORIGINAL);
  });

  it("rejects asynchronously if reading a thenable fails", async () => {
    expect.hasAssertions();

    start();
    const config = {};
    rejectOnRead(config, "then");

    await expect(withRoutesLockfile(config)).rejects.toThrow("then was read");
  });
});

interface Recursive {
  readonly experimental?: Recursive;
  readonly adapterPath?: string;
}
interface Literal {
  readonly adapterPath: typeof ORIGINAL;
}
interface Legacy {
  readonly experimental?: Literal | { readonly typedEnv: true } | undefined;
}
const legacy: Legacy = { experimental: { adapterPath: ORIGINAL } };

describe("withRoutesLockfile and plugin types", () => {
  it("preserves recursive declarations with a broad path", () => {
    expect.hasAssertions();

    const config: Recursive = {};
    const wrapped: Recursive = withRoutesLockfile(config);

    expectTypeOf(withRoutesLockfile(config)).toEqualTypeOf<Recursive>();

    expect(wrapped).toBe(config);
  });

  it("widens a path in one optional legacy branch", () => {
    expect.hasAssertions();

    const config = withRoutesLockfile(legacy);

    expectTypeOf(config.experimental).toEqualTypeOf<
      | {
          readonly adapterPath: string;
        }
      | { readonly typedEnv: true }
      | undefined
    >();

    expect(config).toBe(legacy);
  });

  it("preserves the metadata of a decorated factory", () => {
    expect.hasAssertions();

    start();
    const factory = Object.assign(() => ({ adapterPath: ORIGINAL }), {
      platform: "cdn",
    });
    const wrapped = withRoutesLockfile(factory);

    expectTypeOf(wrapped.platform).toEqualTypeOf<string>();

    expect(wrapped.platform).toBe("cdn");
    expect(wrapped().adapterPath).not.toBe(ORIGINAL);
  });
});

interface PluginFactory {
  readonly provider: string;
  readonly config: () => { readonly provider: string };
}

const fromPlugin = function fromPlugin(this: PluginFactory): {
  readonly provider: string;
} {
  return { provider: this.provider };
};

describe("withRoutesLockfile and factory receivers", () => {
  it("uses the plugin as the receiver of the wrapped method", () => {
    expect.hasAssertions();

    start();
    const plugin: PluginFactory = {
      config: withRoutesLockfile(fromPlugin),
      provider: "hosting",
    };

    expect(plugin.config()).toStrictEqual({ provider: plugin.provider });
  });
});
