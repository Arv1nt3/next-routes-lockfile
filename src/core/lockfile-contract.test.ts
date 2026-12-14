import type { Revalidate, Route } from "./route.js";
import { describe, expect, it, vi } from "vitest";
import { diffRoutes, keepOpenPaths } from "./diff.js";
import { hasSameLines, outsideMergeBases } from "./lockfile-text.js";
import { parseLockfile, serializeLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1\n";
const SECOND_LINE = 2;
const MINUTE = 60;
const TIME: Revalidate = { max: MINUTE, min: MINUTE };
const OPEN: Route = {
  mode: "ppr",
  paths: "*",
  revalidate: undefined,
  route: "/news/[id]",
};

class Article implements Route {
  readonly #time = TIME;
  readonly #mode = "ppr" as const;
  public readonly paths = 0;
  public readonly route = OPEN.route;
  public get mode(): "ppr" {
    return this.#mode;
  }
  public get revalidate(): Revalidate {
    return this.#time;
  }
}

const hiddenTime = (): Route =>
  Object.defineProperty({ ...OPEN, paths: 0 }, "revalidate", {
    enumerable: false,
    value: TIME,
  });

describe("diffRoutes on structural objects", () => {
  it.each([new Article(), hiddenTime()])(
    "checks the interval even with an open count on %j",
    (now) => {
      expect.hasAssertions();

      const withTime = { ...OPEN, revalidate: TIME };

      expect(diffRoutes([OPEN], [now]).changed).toStrictEqual([
        { now, was: OPEN },
      ]);
      expect(diffRoutes([withTime], [now]).changed).toStrictEqual([]);
      expect(keepOpenPaths([OPEN], [now])).toStrictEqual([withTime]);
    },
  );

  it("rejects repeated names on either side in either order", () => {
    expect.hasAssertions();

    const other = { ...OPEN, paths: 0 };
    for (const repeated of [
      [OPEN, other],
      [other, OPEN],
    ]) {
      expect(() => diffRoutes([OPEN], repeated)).toThrow(
        new RangeError('Route "/news/[id]" is listed more than once.'),
      );
      expect(() => diffRoutes(repeated, [OPEN])).toThrow(RangeError);
    }
  });

  it("keeps a star repeated on both current sides", () => {
    expect.hasAssertions();
    expect(keepOpenPaths([OPEN, OPEN], [new Article()])).toStrictEqual([
      { ...OPEN, revalidate: TIME },
    ]);
  });
});

describe("a sparse route list", () => {
  it("refuses an omitted route like any invalid field", () => {
    expect.hasAssertions();

    const routes: Route[] = [OPEN];
    const missing = 1;
    routes.length += missing;

    expect(() => serializeLockfile(routes)).toThrow(RangeError);
  });
});

describe("parseLockfile numeric and mode constraints", () => {
  it.each([
    "dynamic paths=*",
    "dynamic paths=0",
    "dynamic revalidate=60",
    "static revalidate=0",
    "isr",
    "isr revalidate=60..2",
    "ppr revalidate=3..2",
    "isr revalidate=1e-500",
    "isr revalidate=9007199254740993",
    "isr revalidate=0..9007199254740993",
  ])("rejects %s", (rendering) => {
    expect.hasAssertions();
    expect(parseLockfile(`${HEADER}/bad ${rendering}\n`)).toMatchObject({
      ok: false,
      problem: { line: SECOND_LINE },
    });
  });

  it.each([
    "ppr revalidate=0",
    "ppr paths=0",
    "isr revalidate=1..1",
    "isr revalidate=9007199254740992",
    "isr revalidate=5e-324",
  ])("accepts %s", (rendering) => {
    expect.hasAssertions();
    expect(parseLockfile(`${HEADER}/ok ${rendering}\n`)).toMatchObject({
      ok: true,
    });
  });

  it.each([
    ["isr", "an ISR route needs revalidate="],
    [
      "isr revalidate=1.0",
      "expected finite seconds in JavaScript's shortest form after revalidate= (for example 1 or 0.5)",
    ],
    [
      "isr revalidate=2..1",
      "the shortest revalidation time exceeds the longest",
    ],
    ["static revalidate=1", "only ISR and PPR routes have a revalidation time"],
    ["dynamic paths=1", "a dynamic route has no prerendered paths"],
  ] as const)("explains contradictory fields in %s", (fields, reason) => {
    expect.hasAssertions();
    expect(parseLockfile(`${HEADER}/ ${fields}\n`)).toMatchObject({
      problem: { reason },
    });
  });
});

describe("serializeLockfile numeric and mode constraints", () => {
  it("rejects a typed decreasing interval", () => {
    expect.hasAssertions();
    expect(() =>
      serializeLockfile([{ ...OPEN, revalidate: { max: 0, min: MINUTE } }]),
    ).toThrow(RangeError);
  });
});

describe("lockfile encoding and formatting", () => {
  it.each(["\uD800", "\uDC00"])("rejects the unpaired surrogate %j", (unit) => {
    expect.hasAssertions();
    expect(parseLockfile(`${HEADER}/${unit} static\n`)).toMatchObject({
      ok: false,
      problem: {
        reason:
          "the name holds half of a surrogate pair, which UTF-8 text cannot hold",
      },
    });
  });

  it.each(["\uD800\uDC00", "\uFFFD"])("round trips %j", (unit) => {
    expect.hasAssertions();

    const route = { ...OPEN, route: `/${unit}` };

    expect(parseLockfile(serializeLockfile([route]))).toStrictEqual({
      ok: true,
      routes: [route],
    });
  });

  it.each(["", "<<<<<<< ours\n"])(
    "protects a future header after %j and several marks",
    (prefix) => {
      expect.hasAssertions();
      expect(
        parseLockfile(`${prefix}\uFEFF\uFEFF# next-routes-lockfile format 2\n`),
      ).toMatchObject({ problem: { kind: "format" } });
    },
  );

  it("ignores only trailing empty lines when comparing rows", () => {
    expect.hasAssertions();

    const text = `${HEADER}/ static\n`;

    expect(hasSameLines(`\uFEFF${text}\r\n \t\r\n`, text)).toBe(true);
    expect(hasSameLines(text, `${text}\n`)).toBe(true);
    expect(hasSameLines(text, `${HEADER}\n/ static\n`)).toBe(false);
    expect(hasSameLines(text, `${HEADER}/ static\u2028`)).toBe(false);
  });
});

describe("merge marker consistency", () => {
  it.each([
    ["<<< ours", ">>> theirs"],
    ["<<< ours", "===", "===", ">>> theirs"],
    ["<<< ours", "===", "||| base", ">>> theirs"],
  ])(
    "refuses a star near markers in the wrong order %s",
    (...markers: readonly string[]) => {
      expect.hasAssertions();

      const lines = [...markers, "/post static paths=*"];

      expect(parseLockfile(HEADER + lines.join("\n"))).toMatchObject({
        problem: { kind: "conflict" },
      });
    },
  );

  it("leaves a base without its separator intact for inspection", () => {
    expect.hasAssertions();

    const lines = ["<<< ours", "||| base", "/post static paths=*"];

    expect(outsideMergeBases(lines)).toStrictEqual(lines);
  });

  it("does not mistake a labeled equals line for a separator", () => {
    expect.hasAssertions();

    const lines = [
      "<<< ours",
      "||| base",
      "=== example",
      "/post static paths=*",
      "===",
      ">>> theirs",
    ];

    expect(outsideMergeBases(lines)).toStrictEqual([
      "<<< ours",
      "===",
      ">>> theirs",
    ]);
    expect(parseLockfile(HEADER + lines.join("\n"))).toMatchObject({
      problem: { kind: "conflict" },
    });
  });
});

describe("serializeLockfile for JavaScript callers", () => {
  it("retains the original failure when a field cannot be formatted", () => {
    expect.hasAssertions();

    const route = { ...OPEN };
    const cause = new TypeError("no mode");
    Object.defineProperty(route, "mode", {
      get(): never {
        throw cause;
      },
    });

    expect(() => serializeLockfile([route])).toThrow(
      expect.objectContaining({
        cause,
        message: "Cannot write a route with invalid fields in a lockfile.",
      }),
    );
  });

  it.each<readonly [string, unknown]>([
    ["route", 0],
    ["mode", Symbol("isr")],
    ["revalidate", JSON.parse("null")],
    ["paths", Symbol("count")],
  ])("uses RangeError for a bad %s", (field, value) => {
    expect.hasAssertions();

    const route = { ...OPEN };
    Reflect.set(route, field, value);

    expect(() => serializeLockfile([route])).toThrow(RangeError);
  });
});
