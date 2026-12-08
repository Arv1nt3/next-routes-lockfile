import { describe, expect, it, vi } from "vitest";
import { messageOf, reasonOf } from "./errors.js";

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

describe(reasonOf, () => {
  it("gives the message of an error that has no cause", () => {
    expect.hasAssertions();

    expect(reasonOf(new Error("no such file"))).toBe("no such file");
  });

  it("adds the cause of an error, and the cause of that", () => {
    expect.hasAssertions();

    const refused = new Error("connect ECONNREFUSED", { cause: "port 443" });
    const error = new TypeError("fetch failed", { cause: refused });

    expect(reasonOf(error)).toBe(
      "fetch failed: connect ECONNREFUSED: port 443",
    );
  });

  it("gives anything else that was thrown as text", () => {
    expect.hasAssertions();

    expect(reasonOf("out of memory")).toBe("out of memory");
  });
});
