import {
  buildOf,
  every,
  functionsOf,
  handlersOf,
  pagesOf,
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

const ONE_PATH = 1;
const TWO_PATHS = 2;
const TWO_MINUTES = 120;
const NINETY_SEVEN_SECONDS = 97;

// The prerender manifest names the route of every rendered path and the
// payload that the client router fetches for it. Each case comes from a real
// build of Next.js 16.4.6.
describe("classifyRoutes a page named like the payload of a path", () => {
  it("leaves out the payload of a path that a page of its own is named like", () => {
    expect.hasAssertions();

    const route = "/posts/[slug]";
    const sibling = "/posts/one.rsc";
    const build = buildOf({
      appPages: functionsOf(route, sibling),
      prerenders: [
        prerenderOf("/posts/one", every(TWO_MINUTES), route),
        prerenderOf(sibling, every(TWO_MINUTES), route),
        placeholderOf(route),
      ],
    });
    const facts = {
      appRouterRoutes: [route, sibling],
      dataRoutes: [sibling],
      pathOwners: { "/posts/one": route },
      renderedPaths: ["/posts/one"],
    };

    expect(classifyRoutes(withFacts(build, facts))).toStrictEqual([
      routeOf(route, "isr", {
        paths: ONE_PATH,
        revalidate: spanOf(TWO_MINUTES),
      }),
      routeOf(sibling, "dynamic"),
    ]);
  });
});

describe("classifyRoutes a value named like the payload of a path", () => {
  it("counts a path whose value names it like the payload of another path", () => {
    expect.hasAssertions();

    const route = "/chapters/[slug]";
    const twoMinutes = every(TWO_MINUTES);
    const build = buildOf({
      appPages: functionsOf(route),
      prerenders: [
        prerenderOf("/chapters/one", twoMinutes, route),
        prerenderOf("/chapters/one.rsc", twoMinutes, route),
        placeholderOf(route),
      ],
    });
    const facts = {
      dataRoutes: ["/chapters/one.rsc", "/chapters/one.rsc.rsc"],
      pathOwners: { "/chapters/one": route, "/chapters/one.rsc": route },
      renderedPaths: ["/chapters/one", "/chapters/one.rsc"],
    };

    expect(classifyRoutes(withFacts(build, facts))).toStrictEqual([
      routeOf(route, "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(TWO_MINUTES),
      }),
    ]);
  });
});

describe("classifyRoutes a file that is a path of a route", () => {
  it.each(["/ghost", "/other/[slug]"])(
    "keeps a metadata file when its supposed parent %s has no independent evidence",
    (owner) => {
      expect.hasAssertions();

      const file = "/robots.txt";
      const build = withFacts(
        buildOf({
          staticFiles: [staticFileOf(file, "server", "app", "robots.txt.body")],
        }),
        {
          appRouterRoutes: [file],
          handlerRoutes: [file],
          pathOwners: { [file]: owner },
          renderedPaths: [file],
          revalidateTimes: { [file]: NINETY_SEVEN_SECONDS },
        },
      );

      expect(classifyRoutes(build)).toStrictEqual([
        routeOf(file, "isr", { revalidate: spanOf(NINETY_SEVEN_SECONDS) }),
      ]);
    },
  );

  it("uses a declared pattern even if the build omitted its function", () => {
    expect.hasAssertions();

    const file = "/downloads/icon.png";
    const pattern = "/downloads/[file]";
    const build = withFacts(
      buildOf({
        staticFiles: [staticFileOf(file, "server", "app", "icon.png.body")],
      }),
      {
        appRouterRoutes: [pattern],
        pathOwners: { [file]: pattern },
        renderedPaths: [file],
      },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(pattern, "static", { paths: ONE_PATH }),
    ]);
  });
});

describe("classifyRoutes a file and an output for its route", () => {
  it("counts a path handed over as a file among the paths of its route", () => {
    expect.hasAssertions();

    const route = "/downloads/[file]";
    const build = buildOf({
      appRoutes: handlersOf(route),
      prerenders: [
        prerenderOf("/downloads/a.xml", every(NINETY_SEVEN_SECONDS), route),
      ],
      staticFiles: [
        staticFileOf("/downloads/icon.png", "server", "app", "icon.png.body"),
      ],
    });
    const facts = {
      handlerRoutes: [route],
      pathOwners: { "/downloads/a.xml": route, "/downloads/icon.png": route },
      renderedPaths: ["/downloads/a.xml", "/downloads/icon.png"],
      revalidateTimes: { "/downloads/icon.png": NINETY_SEVEN_SECONDS },
    };

    expect(classifyRoutes(withFacts(build, facts))).toStrictEqual([
      routeOf(route, "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(NINETY_SEVEN_SECONDS),
      }),
    ]);
  });
});

describe("classifyRoutes files that are routes of their own", () => {
  it("keeps a Pages file even when a declared App route names it as a path", () => {
    expect.hasAssertions();

    const pattern = "/items/[id]";
    const build = withFacts(
      buildOf({
        appRoutes: handlersOf(pattern),
        staticFiles: [
          staticFileOf("/items/one", "server", "pages", "items", "one.html"),
        ],
      }),
      {
        appRouterRoutes: [pattern],
        pathOwners: { "/items/one": pattern },
      },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(pattern, "dynamic"),
      routeOf("/items/one", "static"),
    ]);
  });

  it("keeps a file that is its own route, a metadata file in a dynamic segment, and a page of the Pages Router", () => {
    expect.hasAssertions();

    const sitemap = "/seg/[slug]/sitemap.xml";
    const build = buildOf({
      pages: pagesOf("/items/[id]"),
      staticFiles: [
        staticFileOf("/robots.txt", "server", "app", "robots.txt.body"),
        staticFileOf("/seg/-/sitemap.xml", "server", "app", "sitemap.body"),
        staticFileOf("/items/one", "server", "pages", "items", "one.html"),
      ],
    });
    const facts = {
      appRouterRoutes: ["/robots.txt", sitemap],
      handlerRoutes: ["/robots.txt", sitemap],
      pathOwners: {
        "/items/one": "/items/[id]",
        "/robots.txt": "/robots.txt",
        "/seg/-/sitemap.xml": sitemap,
      },
    };

    expect(classifyRoutes(withFacts(build, facts))).toStrictEqual([
      routeOf("/items/[id]", "dynamic"),
      routeOf("/items/one", "static"),
      routeOf("/robots.txt", "static"),
      routeOf("/seg/-/sitemap.xml", "static"),
    ]);
  });
});
