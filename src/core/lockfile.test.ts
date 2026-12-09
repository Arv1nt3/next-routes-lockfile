import type { Revalidate, Route } from "./lockfile.js";
import { describe, expect, it, vi } from "vitest";
import { parseLockfile, serializeLockfile } from "./lockfile.js";

vi.setConfig({ testTimeout: 1000 });

const HEADER = "# next-routes-lockfile format 1";
const FIVE_MINUTES = 300;
const ONE_MINUTE = 60;
const TWELVE_PATHS = 12;
const A_QUARTER = 0.25;
const HALF_A_SECOND = 0.5;
const NINETY_AND_THREE_QUARTERS = 90.75;
const NINETY_AND_A_HALF = 90.5;
const SEXTILLION = 1e21;
const FRACTION_OF_A_MICROSECOND = 1.5e-7;
const SEXTILLION_AND_A_HALF = 1.5e21;
const SECOND_LINE = 2;
const HALF_A_MICROSECOND = 5e-7;
const { MAX_VALUE, MIN_VALUE } = Number;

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

  it("accepts CRLF line endings and blank lines", () => {
    expect.hasAssertions();

    const text = [HEADER, "", "/ static", "", ""].join("\r\n");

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

describe("revalidation times that are not whole seconds", () => {
  it.each([
    ["half a second", "0.5", HALF_A_SECOND],
    ["a minute and a half", "90.5", NINETY_AND_A_HALF],
    ["a time too long to write out", "1e+21", SEXTILLION],
    ["a time too short to write out", "1.5e-7", FRACTION_OF_A_MICROSECOND],
    ["a whole time with an exponent", "1.5e+21", SEXTILLION_AND_A_HALF],
    ["a fraction without a point", "5e-7", HALF_A_MICROSECOND],
    ["the longest time a number holds", "1.7976931348623157e+308", MAX_VALUE],
    ["the shortest time a number holds", "5e-324", MIN_VALUE],
  ])("writes %s as %s and reads it back", (_name, text, seconds) => {
    expect.hasAssertions();

    const route: Route = {
      ...blog,
      revalidate: { max: seconds, min: seconds },
    };
    const written = serializeLockfile([route]);

    expect(written).toBe(
      `${HEADER}\n/blog/[slug] isr revalidate=${text} paths=12\n`,
    );
    expect(parseLockfile(written)).toStrictEqual({ ok: true, routes: [route] });
  });

  it.each<readonly [string, Revalidate]>([
    ["0.5..1e+21", { max: SEXTILLION, min: HALF_A_SECOND }],
    ["0.25..90.75", { max: NINETY_AND_THREE_QUARTERS, min: A_QUARTER }],
  ])("reads the range %s between two such times", (range, revalidate) => {
    expect.hasAssertions();

    const text = `${HEADER}
/blog/[slug] isr revalidate=${range} paths=12
`;

    expect(parseLockfile(text)).toStrictEqual({
      ok: true,
      routes: [{ ...blog, revalidate }],
    });
    expect(serializeLockfile([{ ...blog, revalidate }])).toBe(text);
  });
});

describe("routes with control characters in their names", () => {
  it("writes them encoded, so the line shows all it holds", () => {
    expect.hasAssertions();

    const route: Route = { ...home, route: "/a\u001B[31mb\u007F\u0085" };

    expect(serializeLockfile([route])).toBe(
      `${HEADER}\n/a%1B[31mb%7F%C2%85 static\n`,
    );
  });

  it("writes format characters encoded, so a review shows them", () => {
    expect.hasAssertions();

    const route: Route = { ...home, route: "/a\u{200B}b\u{202E}c\u{AD}" };

    expect(serializeLockfile([route])).toBe(
      `${HEADER}\n/a%E2%80%8Bb%E2%80%AEc%C2%AD static\n`,
    );
    expect(parseLockfile(serializeLockfile([route]))).toStrictEqual({
      ok: true,
      routes: [route],
    });
  });
});

describe("routes with white space in their names", () => {
  it("writes the white space encoded, so the route stays one field", () => {
    expect.hasAssertions();

    const route: Route = { ...home, route: "/my page/a\tb c" };

    expect(serializeLockfile([route])).toBe(
      `${HEADER}\n/my%20page/a%09b%20c static\n`,
    );
  });

  it.each([
    "/my page",
    "/my%20page",
    "/50%",
    "/a\u{3000}b",
    "/%25",
    "/a\u0001b",
  ])("reads %s back as it was", (name) => {
    expect.hasAssertions();

    const route: Route = { ...home, route: name };

    expect(parseLockfile(serializeLockfile([route]))).toStrictEqual({
      ok: true,
      routes: [route],
    });
  });

  it("keeps a page named with a space apart from one named with its escape", () => {
    expect.hasAssertions();

    const routes: Route[] = [
      { ...home, route: "/literal space" },
      { ...home, route: "/literal%20space" },
    ];
    const written = serializeLockfile(routes);

    expect(written).toBe(
      `${HEADER}\n/literal%20space static\n/literal%2520space static\n`,
    );
    expect(parseLockfile(written)).toStrictEqual({ ok: true, routes });
  });
});

describe("routes with a % that starts no escape", () => {
  it.each(["/50%", "/a%zz", "/a%C3"])(
    "refuses %s, whose % starts no escape",
    (name) => {
      expect.hasAssertions();
      expect(parseLockfile(`${HEADER}\n${name} static\n`)).toStrictEqual({
        ok: false,
        problem: {
          kind: "content",
          line: SECOND_LINE,
          reason:
            'expected every "%" in a route to start an escape, such as %20 for a space or %25 for "%" itself',
        },
      });
    },
  );
});
