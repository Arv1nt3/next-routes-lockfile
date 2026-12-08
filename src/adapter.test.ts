import { describe, expect, it, vi } from "vitest";
import adapter from "./adapter.js";

vi.setConfig({ testTimeout: 1000 });

describe("the adapter module", () => {
  it("has the adapter as its default export, as Next.js expects", () => {
    expect.hasAssertions();

    expect(adapter["name"]).toBe("next-routes-lockfile");
    expect(adapter.onBuildComplete).toBeTypeOf("function");
  });
});
