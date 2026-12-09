import {
  NEVER,
  buildOf,
  every,
  functionOf,
  functionsOf,
  localizedOf,
  placeholderOf,
  prerenderOf,
  routeOf,
  spanOf,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const TWO_PATHS = 2;
const LOCALES = ["en", "fr"];

// With i18n the copy of a page for a locale has the name of another page,
// when that page lies in a folder named like the locale, or is named like it.
describe("classifyRoutes pages named like the copy of another page", () => {
  it("keeps a page in a folder named like a locale beside the page it shadows", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [
          ...localizedOf("/archive", LOCALES),
          ...localizedOf("/fr/archive", LOCALES),
        ],
        prerenders: [
          prerenderOf("/en/fr/archive", every(ONE_MINUTE), "/fr/archive"),
          prerenderOf("/fr/fr/archive", every(ONE_MINUTE), "/fr/archive"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/archive", "dynamic"),
      routeOf("/fr/archive", "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });

  it("keeps a page named like a locale beside the home page", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [
          ...localizedOf("/index", LOCALES, "/"),
          ...localizedOf("/en", LOCALES),
        ],
        prerenders: [
          prerenderOf("/en", NEVER, "/index"),
          prerenderOf("/fr", NEVER, "/index"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "static"),
      routeOf("/en", "dynamic"),
    ]);
  });
});

// A page of the App Router at `/index` and the home page of the Pages Router
// are both functions with the id `/index`.
describe("classifyRoutes a page at /index beside a home page", () => {
  it("gives the prerender named `/index` to the page of the App Router", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: [functionOf("/index")],
      pages: [functionOf("/index")],
      prerenders: [prerenderOf("/index", NEVER)],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "dynamic"),
      routeOf("/index", "static"),
    ]);
  });

  it("gives the prerender named `/` to the home page", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: [functionOf("/index")],
      pages: [functionOf("/index")],
      prerenders: [prerenderOf("/", every(ONE_MINUTE), "/index")],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "isr", { revalidate: spanOf(ONE_MINUTE) }),
      routeOf("/index", "dynamic"),
    ]);
  });

  it("gives a prerender to a route of the App Router only under its own name", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        appPages: [functionOf("/en")],
        pages: localizedOf("/index", LOCALES, "/"),
        prerenders: [
          prerenderOf("/en", NEVER, "/index"),
          prerenderOf("/fr", NEVER, "/index"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "static"),
      routeOf("/en", "dynamic"),
    ]);
  });
});

// An intercepting route renders the page of another route in place, as a
// photo opened from a feed. Its segment holds a marker before the value.
describe("classifyRoutes intercepting routes", () => {
  it("counts the paths of a route whose intercepted segment stands for a value", () => {
    expect.hasAssertions();

    const route = "/(.)[id]";
    const build = buildOf({
      appPages: functionsOf(route),
      prerenders: [
        placeholderOf(route),
        prerenderOf("/(.)two", NEVER, route),
        prerenderOf("/(.)three", NEVER, route),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "static", { paths: TWO_PATHS }),
    ]);
  });
});
