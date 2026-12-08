import { ADAPTER_PATH, failureFileOf } from "./environment.js";
import { describe, expect, it, vi } from "vitest";
import path from "node:path";

vi.setConfig({ testTimeout: 1000 });

describe("the adapter path", () => {
  it("leads to the adapter module beside the other modules", () => {
    expect.hasAssertions();

    expect(ADAPTER_PATH).toBe(path.join(import.meta.dirname, "adapter.js"));
  });
});

describe(failureFileOf, () => {
  it("names a file beside the snapshot", () => {
    expect.hasAssertions();

    expect(failureFileOf(path.join("tmp", "routes.lock"))).toBe(
      path.join("tmp", "routes.lock.error"),
    );
  });
});
