import { describe, expect, it, vi } from "vitest";
import { setFields, withFields } from "./objects.js";

vi.setConfig({ testTimeout: 1000 });

const WRAPPED = "/wrapped.js";

// A config that a plugin built from a class, with a method that a plugin
// applied later may call. The method reads a private field, which only the
// object that the class made holds.
class PluginConfig {
  public readonly distDir = "build";
  readonly #secret = "kept";

  public buildDirectory(): string {
    return `${this.distDir} ${this.#secret}`;
  }
}

describe(withFields, () => {
  it("sets the fields on a copy and leaves the object alone", () => {
    expect.hasAssertions();

    const source = { adapterPath: "./adapter.mjs", reactStrictMode: true };
    const copy = withFields(source, { adapterPath: WRAPPED });

    expect(copy).toStrictEqual({ adapterPath: WRAPPED, reactStrictMode: true });
    expect(source.adapterPath).toBe("./adapter.mjs");
  });

  it("keeps the prototype, and with it the methods of a class", () => {
    expect.hasAssertions();

    const copy = withFields(new PluginConfig(), { adapterPath: WRAPPED });

    expect(copy).toBeInstanceOf(PluginConfig);
    expect(copy.distDir).toBe("build");
    expect(Reflect.get(copy, "adapterPath")).toBe(WRAPPED);
  });
});

describe(setFields, () => {
  it("sets the fields on the object itself", () => {
    expect.hasAssertions();

    const target = new PluginConfig();
    const result = setFields(target, { adapterPath: WRAPPED });

    expect(result).toBe(target);
    expect(result.buildDirectory()).toBe("build kept");
    expect(Reflect.get(target, "adapterPath")).toBe(WRAPPED);
  });

  it("keeps the fields that a copy would lose", () => {
    expect.hasAssertions();

    const target = { reactStrictMode: true };
    Reflect.defineProperty(target, "distDir", { value: "build" });
    const result = setFields(target, { adapterPath: WRAPPED });

    expect(Reflect.get(result, "distDir")).toBe("build");
  });
});
