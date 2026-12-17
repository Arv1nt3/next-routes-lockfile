import { describe, expect, it, vi } from "vitest";
import { failureOf, messageOf, reasonOf } from "./errors.js";

vi.setConfig({ testTimeout: 1000 });

// Node.js gives an error for several failed attempts no message of its own.
const NO_MESSAGE = "";

describe(messageOf, () => {
  it("survives a value that cannot be converted to text", () => {
    expect.hasAssertions();

    expect(messageOf({ toString: undefined })).toBe("Unknown error");
  });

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
    expect(reasonOf({ cause: "private" })).toBe("[object Object]");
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

describe("exceptional values", () => {
  it("survives an unreadable cause", () => {
    expect.hasAssertions();

    const error = new Error("outer");
    Object.defineProperty(error, "cause", {
      get: () => {
        throw new Error("unreadable");
      },
    });

    expect(reasonOf(error)).toBe("outer");
  });

  it("ends a cycle of causes", () => {
    expect.hasAssertions();

    const error = new Error("outer");
    error.cause = error;

    expect(reasonOf(error)).toBe("outer: …");
  });

  it("ends a recursive aggregate without losing the other reason", () => {
    expect.hasAssertions();

    const error = new AggregateError([], NO_MESSAGE);
    error.errors = [error, new Error("another")];

    expect(reasonOf(error)).toBe("…, another");
  });

  it("bounds a long chain of distinct causes", () => {
    expect.hasAssertions();

    const step = 1;
    const steps = 20;
    const limit = 16;
    let error = new Error("last");
    for (let index = 0; index < steps; index += step) {
      error = new Error("same", { cause: error });
    }

    expect(reasonOf(error)).toBe(`${"same: ".repeat(limit)}…`);
  });
});

describe("bounded aggregate details", () => {
  it("counts depth through nested aggregate entries", () => {
    expect.hasAssertions();

    const limit = 16;
    const step = 1;
    let outer: Error = new Error("last");
    for (let index = 0; index < limit; index += step) {
      outer = new AggregateError([outer], NO_MESSAGE);
    }

    expect(reasonOf(outer)).toBe("…");
  });

  it("limits the whole group even when several errors have causes", () => {
    expect.hasAssertions();

    const groups = 20;
    const limit = 16;
    const errors = Array.from(
      { length: groups },
      () => new Error("outer", { cause: new Error("inner") }),
    );
    const accepted = Array.from({ length: limit }, () => "outer: inner");

    expect(reasonOf(new AggregateError(errors, NO_MESSAGE))).toBe(
      [...accepted, "…"].join(", "),
    );
  });

  it("limits aggregate entries even when they are strings", () => {
    expect.hasAssertions();

    const limit = 32;
    const entries = Array.from({ length: limit }, () => "failure");
    const first = new AggregateError(entries, NO_MESSAGE);
    const rest = new AggregateError([...entries, "more"], NO_MESSAGE);

    expect(reasonOf(first)).toBe(entries.join(", "));
    expect(reasonOf(rest)).toBe([...entries, "…"].join(", "));

    first.cause = "and more";

    expect(reasonOf(first)).toBe(`${entries.join(", ")}: …`);
  });
});

describe("a rejected step", () => {
  it("distinguishes rejection without a reason from success", async () => {
    expect.hasAssertions();

    const noReason = undefined;

    await expect(
      failureOf(vi.fn().mockRejectedValue(noReason)),
    ).resolves.toStrictEqual(new Error("Rejected without a reason"));
  });
});

describe(failureOf, () => {
  it("gives what a step threw", async () => {
    expect.hasAssertions();

    const busy = new Error("EBUSY: resource busy or locked");

    await expect(
      failureOf(async () => {
        await Promise.reject(busy);
      }),
    ).resolves.toBe(busy);
  });

  it("gives nothing for a step that ran through", async () => {
    expect.hasAssertions();

    let ran = false;
    const failure = await failureOf(async () => {
      await Promise.resolve();
      ran = true;
    });

    expect(failure).toBeUndefined();
    expect(ran).toBe(true);
  });
});
