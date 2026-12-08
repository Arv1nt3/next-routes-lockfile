import {
  FALLBACK_PAGE,
  NEVER,
  buildOf,
  every,
  functionOf,
  prerenderOf,
  routeOf,
  spanOf,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const FIVE_MINUTES = 300;
const NO_PATHS = 0;
const ONE_PATH = 1;
const TWO_PATHS = 2;
const LOCALES = ["en", "fr"];
const ROUTE = "/items/[id]";

describe("classifyRoutes fallback page of the Pages Router", () => {
  it("does not take the fallback page for how often the route revalidates", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [functionOf(ROUTE)],
      prerenders: [
        prerenderOf("/items/1", every(ONE_MINUTE), ROUTE),
        prerenderOf(ROUTE, FALLBACK_PAGE),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "isr", {
        paths: ONE_PATH,
        revalidate: spanOf(ONE_MINUTE),
      }),
    ]);
  });

  it("classifies a route whose paths never revalidate as static", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [functionOf(ROUTE)],
      prerenders: [
        prerenderOf("/items/1", NEVER, ROUTE),
        prerenderOf("/items/2", NEVER, ROUTE),
        prerenderOf(ROUTE, FALLBACK_PAGE),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "static", { paths: TWO_PATHS }),
    ]);
  });

  it("records a route with only a fallback page as static with zero paths", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [functionOf(ROUTE)],
      prerenders: [prerenderOf(ROUTE, FALLBACK_PAGE)],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "static", { paths: NO_PATHS }),
    ]);
  });
});

describe("classifyRoutes fallback page with i18n", () => {
  it("knows the fallback page of each locale", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [
          functionOf(ROUTE),
          functionOf("/en/items/[id]"),
          functionOf("/fr/items/[id]"),
        ],
        prerenders: [
          prerenderOf("/en/items/1", NEVER, ROUTE),
          prerenderOf("/fr/items/1", NEVER, ROUTE),
          prerenderOf("/en/items/[id]", FALLBACK_PAGE, ROUTE),
          prerenderOf("/fr/items/[id]", FALLBACK_PAGE, ROUTE),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(ROUTE, "static", { paths: TWO_PATHS }),
    ]);
  });
});

describe("classifyRoutes entries that are not a fallback page", () => {
  it("reads how often a page of the Pages Router without paths revalidates", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [functionOf("/news")],
      prerenders: [prerenderOf("/news", every(FIVE_MINUTES))],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/news", "isr", { revalidate: spanOf(FIVE_MINUTES) }),
    ]);
  });

  it("reads how often the shell of an App Router route revalidates", () => {
    expect.hasAssertions();

    const route = "/shop/[id]";
    const build = buildOf({
      appPages: [functionOf(route)],
      prerenders: [prerenderOf(route, every(FIVE_MINUTES))],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "isr", {
        paths: NO_PATHS,
        revalidate: spanOf(FIVE_MINUTES),
      }),
    ]);
  });
});
