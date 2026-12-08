import {
  FALLBACK_PAGE,
  NEVER,
  buildOf,
  every,
  functionOf,
  functionsOf,
  prerenderOf,
  routeOf,
  spanOf,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const ONE_HOUR = 3600;
const NO_PATHS = 0;
const ONE_PATH = 1;
const TWO_PATHS = 2;
const ROUTE = "/shop/[id]";
const POSTPONED = {
  initialRevalidate: false,
  postponedState: "state",
} as const;

// With Cache Components a route with dynamic segments has a shell of its own,
// which is served for a path that was not rendered at build time. The shell
// waits for the request whenever the page reads its params.
describe("classifyRoutes shells of a route with dynamic segments", () => {
  it("reads a route whose paths are complete as static, whatever its shell does", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf(ROUTE),
      prerenders: [
        prerenderOf("/shop/1", NEVER, ROUTE),
        prerenderOf("/shop/2", NEVER, ROUTE),
        prerenderOf(ROUTE, POSTPONED),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "static", { paths: TWO_PATHS }),
    ]);
  });

  it("reads a route as PPR when one of its paths waits for the request", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf(ROUTE),
      prerenders: [
        prerenderOf("/shop/1", NEVER, ROUTE),
        prerenderOf("/shop/2", POSTPONED, ROUTE),
        prerenderOf(ROUTE, POSTPONED),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "ppr", { paths: TWO_PATHS }),
    ]);
  });

  it("does not take the revalidation time of the shell for that of the paths", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf(ROUTE),
      prerenders: [
        prerenderOf("/shop/1", every(ONE_HOUR), ROUTE),
        prerenderOf(ROUTE, { ...POSTPONED, initialRevalidate: ONE_MINUTE }),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "isr", { paths: ONE_PATH, revalidate: spanOf(ONE_HOUR) }),
    ]);
  });
});

describe("classifyRoutes a route with no path rendered", () => {
  it("reads the route from its shell", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf(ROUTE, "/docs/[...parts]"),
      prerenders: [
        prerenderOf(ROUTE, { ...POSTPONED, initialRevalidate: ONE_MINUTE }),
        prerenderOf("/docs/[...parts]", NEVER),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/docs/[...parts]", "static", { paths: NO_PATHS }),
      routeOf(ROUTE, "ppr", {
        paths: NO_PATHS,
        revalidate: spanOf(ONE_MINUTE),
      }),
    ]);
  });

  it("does not count a shell that knows only some of the values as a path", () => {
    expect.hasAssertions();

    const route = "/[lang]/news/[slug]";
    const build = buildOf({
      appPages: functionsOf(route),
      prerenders: [
        prerenderOf("/en/news/[slug]", POSTPONED, route),
        prerenderOf("/fr/news/[slug]", POSTPONED, route),
        prerenderOf(route, POSTPONED),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "ppr", { paths: NO_PATHS }),
    ]);
  });

  it("never reads a route of the Pages Router from its fallback page", () => {
    expect.hasAssertions();

    const route = "/items/[id]";
    const build = buildOf({
      pages: [functionOf(route)],
      prerenders: [
        prerenderOf(route, { ...FALLBACK_PAGE, postponedState: "state" }),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "static", { paths: NO_PATHS }),
    ]);
  });
});
