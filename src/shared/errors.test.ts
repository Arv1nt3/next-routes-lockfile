import { describe, expect, it, vi } from "vitest";
import { messageOf, reasonOf } from "./errors.js";

vi.setConfig({ testTimeout: 1000 });

// Node.js gives an error for several failed attempts no message of its own.
const NO_MESSAGE = "";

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

describe("reasonOf an error that stands for several", () => {
  it("gives the reason of each one when it has no message of its own", () => {
    expect.hasAssertions();

    // What a request reports when no address of its host answered.
    const refused = new AggregateError(
      [
        new Error("connect ECONNREFUSED ::1:443"),
        new Error("connect ECONNREFUSED 127.0.0.1:443"),
      ],
      NO_MESSAGE,
    );
    const error = new TypeError("fetch failed", { cause: refused });

    expect(reasonOf(error)).toBe(
      "fetch failed: connect ECONNREFUSED ::1:443, connect ECONNREFUSED 127.0.0.1:443",
    );
  });

  it("gives its message when it has one", () => {
    expect.hasAssertions();

    const error = new AggregateError([new Error("first")], "two things failed");

    expect(reasonOf(error)).toBe("two things failed");
  });
});
