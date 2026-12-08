import { describe, expect, it, vi } from "vitest";
import { parseLockfile, serializeLockfile } from "./lockfile.js";
import type { Route } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const FIVE_MINUTES = 300;
const ONE_MINUTE = 60;
const TWELVE_PATHS = 12;

const home: Route = {
  mode: "static",
  paths: undefined,
  revalidate: undefined,
  route: "/",
};
const blog: Route = {
  mode: "isr",
  paths: TWELVE_PATHS,
  revalidate: { max: FIVE_MINUTES, min: FIVE_MINUTES },
  route: "/blog/[slug]",
};
const shop: Route = {
  mode: "ppr",
  paths: 0,
  revalidate: { max: FIVE_MINUTES, min: ONE_MINUTE },
  route: "/shop/[id]",
};
const api: Route = {
  mode: "dynamic",
  paths: undefined,
  revalidate: undefined,
  route: "/api/hello",
};
// A route whose line leaves the number of paths open.
const news: Route = {
  mode: "static",
  paths: "*",
  revalidate: undefined,
  route: "/news/[id]",
};

describe(serializeLockfile, () => {
  it("writes only the header when there are no routes", () => {
    expect.hasAssertions();

    expect(serializeLockfile([])).toBe(`${HEADER}\n`);
  });

  it("writes one line per route with its details", () => {
    expect.hasAssertions();

    expect(serializeLockfile([home, blog, shop, api])).toBe(
      [
        HEADER,
        "/ static",
        "/api/hello dynamic",
        "/blog/[slug] isr revalidate=300 paths=12",
        "/shop/[id] ppr revalidate=60..300 paths=0",
        "",
      ].join("\n"),
    );
  });

  it("writes any number of paths as a star", () => {
    expect.hasAssertions();

    expect(serializeLockfile([news])).toBe(
      `${HEADER}\n/news/[id] static paths=*\n`,
    );
  });

  it("gives the same text whatever the order of the routes", () => {
    expect.hasAssertions();

    expect(serializeLockfile([shop, api, blog, home])).toBe(
      serializeLockfile([home, blog, shop, api]),
    );
  });
});

describe(parseLockfile, () => {
  it("reads back what was written", () => {
    expect.hasAssertions();

    const routes = [home, api, blog, news, shop];

    expect(parseLockfile(serializeLockfile(routes))).toStrictEqual({
      ok: true,
      routes,
    });
  });

  it("accepts CRLF line endings, comments and blank lines", () => {
    expect.hasAssertions();

    const text = [HEADER, "# a comment", "", "/ static", ""].join("\r\n");

    expect(parseLockfile(text)).toStrictEqual({ ok: true, routes: [home] });
  });

  it("reads a single revalidate value as both bounds", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n/isr isr revalidate=60\n`)).toStrictEqual({
      ok: true,
      routes: [
        {
          mode: "isr",
          paths: undefined,
          revalidate: { max: ONE_MINUTE, min: ONE_MINUTE },
          route: "/isr",
        },
      ],
    });
  });
});

describe("parseLockfile header problems", () => {
  it("rejects a file without the header", () => {
    expect.hasAssertions();

    expect(parseLockfile("/ static\n")).toStrictEqual({
      ok: false,
      problem: {
        line: 1,
        reason: `expected the first line to be "${HEADER}"`,
      },
    });
  });

  it("rejects an empty file", () => {
    expect.hasAssertions();

    expect(parseLockfile("")).toStrictEqual({
      ok: false,
      problem: {
        line: 1,
        reason: `expected the first line to be "${HEADER}"`,
      },
    });
  });

  it("rejects a newer format and names the one it reads", () => {
    expect.hasAssertions();

    expect(
      parseLockfile("# next-routes-lockfile format 2\n/ static\n"),
    ).toStrictEqual({
      ok: false,
      problem: {
        line: 1,
        reason:
          'unsupported lockfile format "2"; this version of next-routes-lockfile reads format 1',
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
        reason:
          'expected "<route> <mode> [revalidate=<seconds>] [paths=<count or *>]"',
      },
    });
  });

  it("rejects a route listed twice", () => {
    expect.hasAssertions();

    expect(parseLockfile(`${HEADER}\n/ static\n\n/ dynamic\n`)).toStrictEqual({
      ok: false,
      problem: { line: 4, reason: 'route "/" is listed more than once' },
    });
  });
});
