import { describe, expect, it, vi } from "vitest";
import { setFields } from "./objects.js";

vi.setConfig({ testTimeout: 1000 });

const WRAPPED = "/wrapped.js";

// A config whose class gives its adapter path through a getter and no setter,
// so that an assignment is refused. Its method reads a private field, which
// only the object that the class made holds.
class ReadOnlyConfig {
  readonly #path = "./adapter.mjs";

  public get adapterPath(): string {
    return this.#path;
  }

  public pathOf(): string {
    return this.#path;
  }
}

// The field that an assignment makes on an object that does not have it.
const ASSIGNED = {
  configurable: true,
  enumerable: true,
  value: WRAPPED,
  writable: true,
};

// A config whose adapter path is a getter, with a setter that puts a new
// value somewhere else. The setter cannot be taken away when `isFixed`.
const configWithGetter = (isFixed: boolean): object => {
  const config = {};
  Reflect.defineProperty(config, "adapterPath", {
    configurable: !isFixed,
    enumerable: true,
    get: () => "./adapter.mjs",
    set: (value: unknown) => {
      Reflect.set(config, "askedFor", value);
    },
  });
  return config;
};

const ownFieldOf = (target: object): PropertyDescriptor | undefined =>
  Reflect.getOwnPropertyDescriptor(target, "adapterPath");

describe("setFields on an object that refuses an assignment", () => {
  it("replaces a configurable getter without calling its throwing setter", () => {
    expect.hasAssertions();

    const target = {};
    const setter = vi.fn<() => never>(() => {
      throw new Error("read only");
    });
    Object.defineProperty(target, "adapterPath", {
      configurable: true,
      enumerable: true,
      get: () => "/deploy",
      set: setter,
    });

    expect(setFields(target, { adapterPath: WRAPPED })).toBe(target);
    expect(setter).not.toHaveBeenCalled();
    expect(ownFieldOf(target)).toStrictEqual(ASSIGNED);
  });
});

describe("setFields when a field is read-only", () => {
  it("gives an object whose class has only a getter a field of its own", () => {
    expect.hasAssertions();

    const target = new ReadOnlyConfig();
    const result = setFields(target, { adapterPath: WRAPPED });

    expect(result).toBe(target);
    expect(target.pathOf()).toBe("./adapter.mjs");
    expect(ownFieldOf(target)).toStrictEqual(ASSIGNED);
  });

  it("puts a field in place of a setter that keeps another value", () => {
    expect.hasAssertions();

    const target = configWithGetter(false);
    const result = setFields(target, { adapterPath: WRAPPED });

    expect(result).toBe(target);
    expect(ownFieldOf(target)).toStrictEqual(ASSIGNED);
  });

  it("assigns a field of a sealed object, which can take no new field", () => {
    expect.hasAssertions();

    const target = Object.seal({ adapterPath: "./adapter.mjs" });
    const result = setFields(target, { adapterPath: WRAPPED });

    expect(result).toBe(target);
    expect(target.adapterPath).toBe(WRAPPED);
  });

  it("copies a frozen object, which takes no field", () => {
    expect.hasAssertions();

    const target = Object.freeze({ reactStrictMode: true });
    const result = setFields(target, { adapterPath: WRAPPED });

    expect(result).not.toBe(target);
    expect(result).toStrictEqual({
      adapterPath: WRAPPED,
      reactStrictMode: true,
    });
  });

  it("copies an object whose setter keeps another value, even when it takes the other fields", () => {
    expect.hasAssertions();

    const target = configWithGetter(true);
    const result = setFields(target, {
      adapterPath: WRAPPED,
      distDir: "build",
    });

    expect(result).not.toBe(target);
    expect(Reflect.get(result, "adapterPath")).toBe(WRAPPED);
    expect(Reflect.get(result, "distDir")).toBe("build");
  });
});
