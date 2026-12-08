import {
  NEVER,
  buildOf,
  every,
  functionOf,
  functionsOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
  staticFileOf,
  withFacts,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const THIRTY_SECONDS = 30;
const ONE_MINUTE = 60;
const ONE_PATH = 1;
const TWO_PATHS = 2;
const ROUTE = "/shop/[id]";
const POSTPONED = {
  initialRevalidate: false,
  postponedState: "state",
} as const;

// Next.js 16.2 hands an adapter no output for a route handler named like a
// metadata file. The routes manifest of the build still lists the handler.
describe("classifyRoutes route handlers the outputs leave out", () => {
  it("records a handler that only the manifest lists as rendered on request", () => {
    expect.hasAssertions();

    const build = withFacts(buildOf({ appPages: functionsOf("/") }), {
      handlerRoutes: ["/sitemap.xml"],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "dynamic"),
      routeOf("/sitemap.xml", "dynamic"),
    ]);
  });

  it("reads a handler that the outputs list from the outputs", () => {
    expect.hasAssertions();

    const robots = staticFileOf("/robots.txt", "server", "app", "robots.body");
    const outputs = {
      appRoutes: [functionOf("/feed.xml")],
      prerenders: [prerenderOf("/feed.xml", every(ONE_MINUTE))],
      staticFiles: [robots],
    };
    const build = withFacts(buildOf(outputs), {
      handlerRoutes: ["/feed.xml", "/robots.txt"],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/feed.xml", "isr", { revalidate: spanOf(ONE_MINUTE) }),
      routeOf("/robots.txt", "static"),
    ]);
  });

  it("knows a metadata file in a dynamic segment by the name of its file", () => {
    expect.hasAssertions();

    const file = staticFileOf("/shop/-/icon.png", "server", "app", "icon.body");
    const build = withFacts(buildOf({ staticFiles: [file] }), {
      handlerRoutes: ["/shop/[id]/icon.png"],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/shop/-/icon.png", "static"),
    ]);
  });
});

// With Cache Components a route may leave its whole page to the request. Its
// prerender then has an empty file for a shell.
describe("classifyRoutes shells that prerender nothing", () => {
  it("reads a route whose shell is empty as rendered on request", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({
        appPages: functionsOf("/account", "/cart", ROUTE),
        prerenders: [
          prerenderOf("/account", POSTPONED),
          prerenderOf("/cart", POSTPONED),
          prerenderOf(ROUTE, POSTPONED),
        ],
      }),
      { emptyShells: ["/account", ROUTE] },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/account", "dynamic"),
      routeOf("/cart", "ppr"),
      routeOf(ROUTE, "dynamic"),
    ]);
  });

  it("does not count a path whose shell is empty", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({
        appPages: functionsOf(ROUTE),
        prerenders: [
          prerenderOf("/shop/1", NEVER, ROUTE),
          prerenderOf("/shop/2", POSTPONED, ROUTE),
          prerenderOf(ROUTE, POSTPONED),
        ],
      }),
      { emptyShells: ["/shop/2", ROUTE] },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "static", { paths: ONE_PATH }),
    ]);
  });
});

// A page of the Pages Router that answers "not found" at build time is
// prerendered without a page, when the app has no static 404 page. How often
// it is rendered again is in the prerender manifest only.
describe("classifyRoutes prerenders without a page", () => {
  it("takes the revalidation time from the manifest", () => {
    expect.hasAssertions();

    const route = "/items/[id]";
    const outputs = {
      pages: [functionOf(route), functionOf("/promo")],
      prerenders: [
        prerenderOf("/items/1", every(ONE_MINUTE), route),
        placeholderOf("/items/9", route),
        placeholderOf("/promo"),
      ],
    };
    const build = withFacts(buildOf(outputs), {
      revalidateTimes: { "/items/9": THIRTY_SECONDS, "/promo": ONE_MINUTE },
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(THIRTY_SECONDS, ONE_MINUTE),
      }),
      routeOf("/promo", "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });

  it("reads one that the manifest has no time for as static", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({
        pages: [functionOf("/promo")],
        prerenders: [placeholderOf("/promo")],
      }),
      { revalidateTimes: { "/other": ONE_MINUTE } },
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/promo", "static")]);
  });

  it("trusts a prerender that says it never revalidates", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({
        pages: [functionOf("/promo")],
        prerenders: [prerenderOf("/promo", NEVER)],
      }),
      { revalidateTimes: { "/promo": ONE_MINUTE } },
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/promo", "static")]);
  });
});
