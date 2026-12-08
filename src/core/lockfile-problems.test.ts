import { describe, expect, it, vi } from "vitest";
import { openRoutesOf, parseLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const FIVE_MINUTES = 300;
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
        line: 1,
        newerFormat: false,
        reason: `expected the first line to be "${HEADER}"`,
      },
    });
  });
});

describe("parseLockfile formats", () => {
  it("rejects a newer format and names the one it reads", () => {
    expect.hasAssertions();

    expect(
      parseLockfile("# next-routes-lockfile format 2\n/ static\n"),
    ).toStrictEqual({
      ok: false,
      problem: {
        line: 1,
        newerFormat: true,
        reason:
          'unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1',
      },
    });
  });

  it.each(["0", "01", "one"])(
    "rejects the format %j without taking it for a newer one",
    (format) => {
      expect.hasAssertions();

      expect(
        parseLockfile(`# next-routes-lockfile format ${format}\n`),
      ).toStrictEqual({
        ok: false,
        problem: {
          line: 1,
          newerFormat: false,
          reason: `unsupported lockfile format "${format}"; this version of next-routes-lockfile reads format 1`,
        },
      });
    },
  );

  it("shows a control character of the header as an escape", () => {
    expect.hasAssertions();

    expect(
      parseLockfile("# next-routes-lockfile format 1\thidden\n"),
    ).toMatchObject({
      problem: {
        reason: String.raw`unsupported lockfile format "1\thidden"; this version of next-routes-lockfile reads format 1`,
      },
    });
  });
});

describe("parseLockfile newer formats below the first line", () => {
  const newerHeader = "# next-routes-lockfile format 2";
  const newerFormat = {
    newerFormat: true,
    reason:
      'unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1',
  };

  it("finds the header of a newer format below the marker of a merge conflict", () => {
    expect.hasAssertions();

    const text = ["<<<<<<< HEAD", "=======", newerHeader, "/ static", ""];

    expect(parseLockfile(text.join("\n"))).toStrictEqual({
      ok: false,
      problem: { ...newerFormat, line: 3 },
    });
  });

  it("finds it below a blank line", () => {
    expect.hasAssertions();

    expect(parseLockfile(`\n${newerHeader}\n/ static\n`)).toStrictEqual({
      ok: false,
      problem: { ...newerFormat, line: 2 },
    });
  });

  it("finds it on one side of a conflict between two formats", () => {
    expect.hasAssertions();

    const text = [
      "<<<<<<< HEAD",
      HEADER,
      "/ static",
      "=======",
      newerHeader,
      "/ dynamic",
      ">>>>>>> upgrade",
      "",
    ];

    expect(parseLockfile(text.join("\r\n"))).toStrictEqual({
      ok: false,
      problem: { ...newerFormat, line: 5 },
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
        line: 3,
        newerFormat: false,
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
          line: 3,
          newerFormat: false,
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
          line: 3,
          newerFormat: false,
          reason: "expected a finite number of seconds after revalidate=",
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
        line: 4,
        newerFormat: false,
        reason: 'route "/" is listed more than once',
      },
    });
  });

  it("shows a control character in the name of a route as an escape", () => {
    expect.hasAssertions();

    const line = "/a\u001B[2J static";

    expect(parseLockfile(`${HEADER}\n${line}\n${line}\n`)).toMatchObject({
      problem: {
        reason: String.raw`route "/a\u001b[2J" is listed more than once`,
      },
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
