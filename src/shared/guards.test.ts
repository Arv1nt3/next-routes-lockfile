import { describe, expect, it, vi } from "vitest";
import { isList, isRecord } from "./guards.js";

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
