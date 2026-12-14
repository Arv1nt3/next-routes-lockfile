import { describe, expect, it, vi } from "vitest";
import { openRoutesOf } from "./lockfile-lines.js";
import { parseLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const FIVE_MINUTES = 300;
const THIRD_LINE = 3;
const ROUTE_LINE_SHAPE =
  "<route> <mode> [revalidate=<seconds>[..<seconds>]] [paths=<count or *>]";

describe("parseLockfile header problems", () => {
  it.each([
    "/ static\n",
    "",
    "# next-routes-lock format 1\n/ static\n",
    "# next-routes-lockfile format \n",
  ])("rejects %j, which does not start with the header", (text) => {
    expect.hasAssertions();

    expect(parseLockfile(text)).toStrictEqual({
      ok: false,
      problem: {
        kind: "content",
        line: 1,
        reason: `expected the first line to be "${HEADER}"`,
      },
    });
  });
});

describe("parseLockfile line problems", () => {
  it.each([
    ["a line without a mode", "/about"],
    ["an unknown mode", "/about cached"],
    ["a route that does not start with a slash", "about static"],
    ["details in the wrong order", "/a isr paths=2 revalidate=60"],
    ["a revalidate value that is not a number", "/a isr revalidate=soon"],
    ["a revalidate value that ends in a point", "/a isr revalidate=90."],
    ["a revalidate value that starts with a point", "/a isr revalidate=.5"],
    ["a revalidate value with two points", "/a isr revalidate=1.5.5"],
    ["a revalidate value below zero", "/a isr revalidate=-5"],
    ["an exponent without a sign", "/a isr revalidate=1e21"],
    ["an exponent without digits", "/a isr revalidate=1e+"],
    ["an exponent in capitals", "/a isr revalidate=1E+21"],
    ["a range with three points", "/a isr revalidate=1...2"],
    ["a range without an end", "/a isr revalidate=1.."],
    ["a range that ends in a point", "/a isr revalidate=1..2."],
    ["a range that ends in a bare exponent", "/a isr revalidate=1..2e+"],
    ["a path count that is not a number", "/a static paths=many"],
    ["a path count with two stars", "/a static paths=**"],
    ["a path count with a number and a star", "/a static paths=2*"],
    ["text after the details", "/a static paths=2 extra"],
    ["leading whitespace", " /a static"],
  ])("rejects %s", (_name, line) => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n/ static\n${line}\n`)).toStrictEqual({
      ok: false,
      problem: {
        kind: "content",
        line: 3,
        reason: `expected "${ROUTE_LINE_SHAPE}"`,
      },
    });
  });
});

describe("parseLockfile path counts", () => {
  it.each(["9007199254740992", "99999999999999999999999"])(
    "rejects the count %s, which is too large to read exactly",
    (count) => {
      expect.hasAssertions();

      expect(
        parseLockfile(`${HEADER}\n/ static\n/a static paths=${count}\n`),
      ).toStrictEqual({
        ok: false,
        problem: {
          kind: "content",
          line: 3,
          reason: "expected a number of paths up to 9007199254740991, or *",
        },
      });
    },
  );

  it("reads the largest count that it reads exactly", () => {
    expect.hasAssertions();

    expect(
      parseLockfile(`${HEADER}\n/a static paths=9007199254740991\n`),
    ).toMatchObject({
      routes: [{ paths: Number.MAX_SAFE_INTEGER, route: "/a" }],
    });
  });
});

describe("parseLockfile revalidation times", () => {
  it.each(["1e+400", "1e+400..5", "5..1e+400"])(
    "rejects the time %s, which is too large to be a number",
    (time) => {
      expect.hasAssertions();

      expect(
        parseLockfile(`${HEADER}\n/ static\n/a isr revalidate=${time}\n`),
      ).toStrictEqual({
        ok: false,
        problem: {
          kind: "content",
          line: 3,
          reason:
            "expected finite seconds in JavaScript's shortest form after revalidate= (for example 1 or 0.5)",
        },
      });
    },
  );
});

describe("parseLockfile routes that are listed twice", () => {
  it("rejects a route listed twice", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n/ static\n\n/ dynamic\n`)).toStrictEqual({
      ok: false,
      problem: {
        kind: "content",
        line: 4,
        reason: "route / is listed more than once",
      },
    });
  });

  // A search of the lockfile for the name in the problem finds the line.
  it("names the route as the lockfile spells it", () => {
    expect.hasAssertions();

    const line = "/old%20name%25 static";

    expect(parseLockfile(`${HEADER}\n${line}\n${line}\n`)).toMatchObject({
      problem: { reason: "route /old%20name%25 is listed more than once" },
    });
  });

  it("encodes a control character in the name of a route", () => {
    expect.hasAssertions();

    const line = "/a\u001B[2J static";

    expect(parseLockfile(`${HEADER}\n${line}\n${line}\n`)).toMatchObject({
      problem: { reason: "route /a%1B[2J is listed more than once" },
    });
  });
});

// A search of the lockfile for the name in the problem finds the line, also
// when the line spells the name in a way that `update` does not.
describe("parseLockfile names a route listed twice as the line spells it", () => {
  it("keeps an escape that stands for a character that needs none", () => {
    expect.hasAssertions();

    const text = `${HEADER}\n/abc static\n/%61bc static\n`;

    expect(parseLockfile(text)).toMatchObject({
      problem: {
        line: THIRD_LINE,
        reason: "route /%61bc is listed more than once",
      },
    });
  });

  it("encodes a format character in the name of a route", () => {
    expect.hasAssertions();

    const line = "/a\u{200B}b static";

    expect(parseLockfile(`${HEADER}\n${line}\n${line}\n`)).toMatchObject({
      problem: { reason: "route /a%E2%80%8Bb is listed more than once" },
    });
  });
});

describe(openRoutesOf, () => {
  it("gives the routes whose number of paths is left open", () => {
    expect.hasAssertions();

    const text = `${HEADER}\n/ static\n/blog/[slug] isr revalidate=300 paths=*\n/shop/[id] static paths=3\n`;

    expect(openRoutesOf(text)).toStrictEqual([
      {
        mode: "isr",
        paths: "*",
        revalidate: { max: FIVE_MINUTES, min: FIVE_MINUTES },
        route: "/blog/[slug]",
      },
    ]);
  });

  it("reads the lines it can in a file with the markers of a merge conflict", () => {
    expect.hasAssertions();

    const text = [
      HEADER,
      "<<<<<<< HEAD",
      "/blog/[slug] static paths=*",
      "/docs/[id] static paths=2",
      "=======",
      "/blog/[slug] static paths=4",
      "/docs/[id] static paths=*",
      ">>>>>>> feature",
      "",
    ].join("\r\n");

    expect(openRoutesOf(text).map(({ route }) => route)).toStrictEqual([
      "/blog/[slug]",
      "/docs/[id]",
    ]);
  });

  it("finds none in a file without lines to read", () => {
    expect.hasAssertions();

    expect(openRoutesOf("")).toStrictEqual([]);
    expect(openRoutesOf("not a lockfile\n")).toStrictEqual([]);
  });
});
