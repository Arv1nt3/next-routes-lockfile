import {
  NEVER,
  buildOf,
  edgeFunctionOf,
  every,
  functionOf,
  functionsOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const FIVE_MINUTES = 300;
const ONE_PATH = 1;
const TWO_PATHS = 2;
const THREE_PATHS = 3;
const POSTPONED = {
  initialRevalidate: false,
  postponedState: "state",
} as const;

describe("classifyRoutes modes", () => {
  it("returns no routes for an empty build", () => {
    expect.hasAssertions();

    expect(classifyRoutes(buildOf({}))).toStrictEqual([]);
  });

  it("classifies a function without a prerender as dynamic", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/dashboard"),
      appRoutes: functionsOf("/api/hello"),
      pages: functionsOf("/legacy/ssr"),
      pagesApi: functionsOf("/api/ping"),
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/api/hello", "dynamic"),
      routeOf("/api/ping", "dynamic"),
      routeOf("/dashboard", "dynamic"),
      routeOf("/legacy/ssr", "dynamic"),
    ]);
  });

  it("classifies a prerender that never revalidates as static", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/about"),
      prerenders: [prerenderOf("/about", NEVER)],
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/about", "static")]);
  });

  it("classifies a prerender that revalidates as ISR with its interval", () => {
    expect.hasAssertions();

    const build = buildOf({
      appRoutes: functionsOf("/api/feed"),
      prerenders: [prerenderOf("/api/feed", every(ONE_MINUTE))],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/api/feed", "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });
});

describe("classifyRoutes on the edge runtime", () => {
  it("names a function by its pathname, because its id is its entry there", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: [
        edgeFunctionOf("app/shop/page", "/shop"),
        edgeFunctionOf("app/shop/page.rsc", "/shop.rsc"),
      ],
      appRoutes: [edgeFunctionOf("app/api/geo/route", "/api/geo")],
      pages: [
        edgeFunctionOf("pages/legacy", "/legacy"),
        edgeFunctionOf("pages/legacy", "/_next/data/build-id/legacy.json"),
      ],
      pagesApi: [edgeFunctionOf("pages/api/ping", "/api/ping")],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/api/geo", "dynamic"),
      routeOf("/api/ping", "dynamic"),
      routeOf("/legacy", "dynamic"),
      routeOf("/shop", "dynamic"),
    ]);
  });
});

describe("classifyRoutes partial prerendering", () => {
  it("classifies a prerender with a postponed part as PPR", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/partial", "/cached"),
      prerenders: [
        prerenderOf("/partial", POSTPONED),
        prerenderOf("/cached", { ...POSTPONED, initialRevalidate: ONE_MINUTE }),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/cached", "ppr", { revalidate: spanOf(ONE_MINUTE) }),
      routeOf("/partial", "ppr"),
    ]);
  });

  it("does not take an unset postponed state for PPR", () => {
    expect.hasAssertions();

    const fallback = { ...NEVER, postponedState: undefined };
    const build = buildOf({ prerenders: [prerenderOf("/static", fallback)] });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/static", "static")]);
  });
});

describe("classifyRoutes dynamic segments", () => {
  it("counts the paths rendered at build time", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/blog/[slug]"),
      prerenders: [
        prerenderOf("/blog/a", every(FIVE_MINUTES), "/blog/[slug]"),
        prerenderOf("/blog/b", every(FIVE_MINUTES), "/blog/[slug]"),
        placeholderOf("/blog/[slug]"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/blog/[slug]", "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(FIVE_MINUTES),
      }),
    ]);
  });

  it("records a route with no path rendered yet as static with zero paths", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/docs/[...parts]"),
      prerenders: [placeholderOf("/docs/[...parts]")],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/docs/[...parts]", "static", { paths: 0 }),
    ]);
  });

  it("gives no path count to a route that is rendered on request", () => {
    expect.hasAssertions();

    const build = buildOf({ appPages: functionsOf("/products/[id]") });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/products/[id]", "dynamic"),
    ]);
  });
});

describe("classifyRoutes paths that differ", () => {
  it("records the shortest and longest interval when paths disagree", () => {
    expect.hasAssertions();

    const build = buildOf({
      prerenders: [
        prerenderOf("/news/a", every(FIVE_MINUTES), "/news/[id]"),
        prerenderOf("/news/b", NEVER, "/news/[id]"),
        prerenderOf("/news/c", every(ONE_MINUTE), "/news/[id]"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/news/[id]", "isr", {
        paths: THREE_PATHS,
        revalidate: spanOf(ONE_MINUTE, FIVE_MINUTES),
      }),
    ]);
  });

  it("classifies a route as PPR when only its shell has a postponed part", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/shop/[id]"),
      prerenders: [
        prerenderOf("/shop/1", NEVER, "/shop/[id]"),
        prerenderOf("/shop/[id]", POSTPONED),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/shop/[id]", "ppr", { paths: ONE_PATH }),
    ]);
  });
});

describe("classifyRoutes filtering", () => {
  it("ignores the payload entries Next.js lists beside each page", () => {
    expect.hasAssertions();

    const route = "/blog/[slug]";
    const build = buildOf({
      pages: [
        ...functionsOf("/legacy/ssr"),
        functionOf("/_next/data/build-id/legacy/ssr.json"),
      ],
      prerenders: [
        prerenderOf("/blog/a", NEVER, route),
        prerenderOf("/blog/a.rsc", NEVER, route),
        prerenderOf(
          String.raw`\blog\a.segments\_tree.segment.rsc`,
          NEVER,
          route,
        ),
        prerenderOf("/_next/data/build-id/blog/a.json", NEVER, route),
        prerenderOf("/feed.rsc", NEVER),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "static", { paths: ONE_PATH }),
      routeOf("/legacy/ssr", "dynamic"),
    ]);
  });

  it("leaves out the pages Next.js adds on its own", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: functionsOf("/", "/_not-found", "/_global-error"),
      pages: functionsOf("/_error"),
      prerenders: [
        prerenderOf("/_not-found", NEVER),
        prerenderOf("/_global-error", NEVER),
        prerenderOf("/404", NEVER),
        prerenderOf("/500", NEVER),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/", "dynamic")]);
  });

  it("sorts routes and encodes whitespace in their names", () => {
    expect.hasAssertions();

    const build = buildOf({ appPages: functionsOf("/b", "/my page", "/a") });

    expect(classifyRoutes(build).map((route) => route.route)).toStrictEqual([
      "/a",
      "/b",
      "/my%20page",
    ]);
  });
});
