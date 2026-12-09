import type { Revalidate, Route } from "./lockfile.js";
import { describe, expect, it, vi } from "vitest";
import { serializeLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const SHAPE =
  'expected "<route> <mode> [revalidate=<seconds>[..<seconds>]] [paths=<count or *>]"';
const MINUTE = 60;
const NEGATIVE = -1;
const HALF = 0.5;
const ONE_MORE = 1;
const UNSAFE_COUNT = Number.MAX_SAFE_INTEGER + ONE_MORE;

const home: Route = {
  mode: "static",
  paths: undefined,
  revalidate: undefined,
  route: "/",
};

// A route whose mode is none of the four, as code in JavaScript can pass.
const withMode = (mode: string): Route => {
  const route = { ...home };
  Reflect.set(route, "mode", mode);
  return route;
};

// A route that cannot be written, the line it would give, and why.
interface Refusal {
  readonly line: string;
  readonly reason: string;
  readonly route: Route;
}

const refusalOf = (line: string, reason: string): RangeError =>
  new RangeError(`Cannot write the line ${line} in a lockfile: ${reason}.`);

describe("serializeLockfile with a name or mode that would not read back", () => {
  it.each<Refusal>([
    { line: "0 static", reason: SHAPE, route: { ...home, route: "0" } },
    { line: " static", reason: SHAPE, route: { ...home, route: "" } },
    { line: "/ fast", reason: SHAPE, route: withMode("fast") },
  ])("refuses $line", ({ line, reason, route }) => {
    expect.hasAssertions();

    expect(() => serializeLockfile([route])).toThrow(
      refusalOf(JSON.stringify(line), reason),
    );
  });

  it("refuses a route given twice", () => {
    expect.hasAssertions();

    expect(() => serializeLockfile([home, home])).toThrow(
      refusalOf('"/ static"', "route / is listed more than once"),
    );
  });

  it("names the line with its invisible characters escaped", () => {
    expect.hasAssertions();

    expect(() => serializeLockfile([withMode("a\u{2028}b")])).toThrow(
      refusalOf(String.raw`"/ a\u2028b"`, SHAPE),
    );
  });
});

// A copy of a value with one field set to a value of another type, as code in
// JavaScript can pass.
const withField = <Value extends object>(
  value: Value,
  field: string,
  other: unknown,
): Value => {
  const copy = { ...value };
  Reflect.set(copy, field, other);
  return copy;
};

const OTHER_ROUTE =
  "it would read back as another route, as a field holds a value that the line cannot spell";
const HALF_PAIR =
  "the name holds half of a surrogate pair, which UTF-8 text cannot hold";
const MINUTES: Revalidate = { max: MINUTE, min: MINUTE };
const timed: Route = { ...home, mode: "isr", revalidate: MINUTES };

describe("serializeLockfile with a field that reads back as another", () => {
  it.each<Refusal>([
    {
      line: "/ isr revalidate=15",
      reason: OTHER_ROUTE,
      route: withMode("isr revalidate=15"),
    },
    {
      line: "/ static\n/more dynamic",
      reason: OTHER_ROUTE,
      route: withMode("static\n/more dynamic"),
    },
    {
      line: "/ isr revalidate=60..60",
      reason: OTHER_ROUTE,
      route: { ...timed, revalidate: withField(MINUTES, "min", "60") },
    },
    {
      line: "/[id] static paths=3",
      reason: OTHER_ROUTE,
      route: withField({ ...home, route: "/[id]" }, "paths", "3"),
    },
    {
      line: "/\u{D800} static",
      reason: HALF_PAIR,
      route: { ...home, route: "/\u{D800}" },
    },
  ])("refuses $line", ({ line, reason, route }) => {
    expect.hasAssertions();

    expect(() => serializeLockfile([route])).toThrow(
      refusalOf(JSON.stringify(line), reason),
    );
  });

  it("writes a route that reads back as it is", () => {
    expect.hasAssertions();

    expect(serializeLockfile([timed])).toBe(
      "# next-routes-lockfile format 1\n/ isr revalidate=60\n",
    );
  });
});

describe("serializeLockfile with a number that would not read back", () => {
  it.each<Refusal>([
    {
      line: "/ isr revalidate=-1",
      reason: SHAPE,
      route: { ...home, mode: "isr", revalidate: { max: -1, min: -1 } },
    },
    {
      line: "/ isr revalidate=Infinity",
      reason: SHAPE,
      route: {
        ...home,
        mode: "isr",
        revalidate: {
          max: Number.POSITIVE_INFINITY,
          min: Number.POSITIVE_INFINITY,
        },
      },
    },
    {
      line: "/ isr revalidate=60..NaN",
      reason: SHAPE,
      route: {
        ...home,
        mode: "isr",
        revalidate: { max: Number.NaN, min: MINUTE },
      },
    },
    {
      line: "/[id] static paths=0.5",
      reason: SHAPE,
      route: { ...home, paths: HALF, route: "/[id]" },
    },
    {
      line: "/[id] static paths=-1",
      reason: SHAPE,
      route: { ...home, paths: NEGATIVE, route: "/[id]" },
    },
    {
      line: `/[id] static paths=${String(UNSAFE_COUNT)}`,
      reason: `expected a number of paths up to ${String(Number.MAX_SAFE_INTEGER)}, or *`,
      route: { ...home, paths: UNSAFE_COUNT, route: "/[id]" },
    },
  ])("refuses $line", ({ line, reason, route }) => {
    expect.hasAssertions();

    expect(() => serializeLockfile([route])).toThrow(
      refusalOf(JSON.stringify(line), reason),
    );
  });
});
