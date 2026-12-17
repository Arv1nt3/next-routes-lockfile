import { describe, expect, it, vi } from "vitest";
import { isList, isMapping, isRecord, isRouteName } from "./guards.js";

vi.setConfig({ testTimeout: 1000 });

interface Case {
  readonly value: unknown;
}

describe(isRecord, () => {
  it.each<Case>([{ value: {} }, { value: { name: "adapter" } }, { value: [] }])(
    "accepts $value",
    ({ value }) => {
      expect.hasAssertions();

      expect(isRecord(value)).toBe(true);
    },
  );

  it.each<Case>([
    { value: undefined },
    { value: "text" },
    { value: 0 },
    { value: JSON.parse("null") },
  ])("rejects $value", ({ value }) => {
    expect.hasAssertions();

    expect(isRecord(value)).toBe(false);
  });
});

describe(isList, () => {
  it("accepts an array, whatever it holds", () => {
    expect.hasAssertions();

    expect(isList([])).toBe(true);
    expect(isList(["text", 0])).toBe(true);
  });

  it.each<Case>([{ value: {} }, { value: "text" }, { value: undefined }])(
    "rejects $value",
    ({ value }) => {
      expect.hasAssertions();

      expect(isList(value)).toBe(false);
    },
  );
});

describe(isMapping, () => {
  it("accepts an object that is not a list", () => {
    expect.hasAssertions();

    expect(isMapping({ "/a": 1 })).toBe(true);
  });

  it.each<Case>([
    { value: [] },
    { value: ["/a"] },
    { value: JSON.parse("null") },
    { value: "text" },
  ])("rejects $value", ({ value }) => {
    expect.hasAssertions();

    expect(isMapping(value)).toBe(false);
  });
});

describe(isRouteName, () => {
  it.each(["/wrong\u0000name", "/\uD800", "/\uDFFF"])(
    "rejects a name that cannot identify a file %j",
    (name) => {
      expect.hasAssertions();

      expect(isRouteName(name)).toBe(false);
    },
  );

  it("accepts a percent escape, a genuine replacement character and an astral name", () => {
    expect.hasAssertions();

    expect(isRouteName("/%00/\uFFFD/\u{1F525}")).toBe(true);
  });

  it.each(["/", "/blog/[slug]"])("accepts %j", (name) => {
    expect.hasAssertions();

    expect(isRouteName(name)).toBe(true);
  });

  it.each<Case>([{ value: "0" }, { value: "" }, { value: "a/" }, { value: 1 }])(
    "rejects $value",
    ({ value }) => {
      expect.hasAssertions();

      expect(isRouteName(value)).toBe(false);
    },
  );
});
