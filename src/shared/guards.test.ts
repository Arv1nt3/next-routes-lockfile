import { describe, expect, it, vi } from "vitest";
import { isRecord } from "./guards.js";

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
