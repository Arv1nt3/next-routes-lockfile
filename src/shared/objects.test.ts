import { describe, expect, it, vi } from "vitest";
import { withFields } from "./objects.js";

vi.setConfig({ testTimeout: 1000 });

// A config that a plugin built from a class, with a method that a plugin
// applied later may call.
class PluginConfig {
  public readonly distDir = "build";

  public buildDirectory(): string {
    return this.distDir;
  }
}

describe(withFields, () => {
  it("sets the fields on a copy and leaves the object alone", () => {
    expect.hasAssertions();

    const source = { adapterPath: "./adapter.mjs", reactStrictMode: true };
    const copy = withFields(source, { adapterPath: "/wrapped.js" });

    expect(copy).toStrictEqual({
      adapterPath: "/wrapped.js",
      reactStrictMode: true,
    });
    expect(source.adapterPath).toBe("./adapter.mjs");
  });

  it("keeps the prototype, and with it the methods of a class", () => {
    expect.hasAssertions();

    const copy = withFields(new PluginConfig(), { adapterPath: "/wrapped.js" });

    expect(copy).toBeInstanceOf(PluginConfig);
    expect(copy.buildDirectory()).toBe("build");
    expect(Reflect.get(copy, "adapterPath")).toBe("/wrapped.js");
  });
});
