import { describe, expect, it, vi } from "vitest";
import { messageOf } from "./errors.js";

vi.setConfig({ testTimeout: 1000 });

describe(messageOf, () => {
  it("gives the message of an error", () => {
    expect.hasAssertions();

    expect(messageOf(new TypeError("fetch failed"))).toBe("fetch failed");
  });

  it("gives anything else that was thrown as text", () => {
    expect.hasAssertions();

    expect(messageOf("out of memory")).toBe("out of memory");
  });
});
