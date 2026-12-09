import {
  NEVER,
  buildOf,
  every,
  functionsOf,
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

const ONE_MINUTE = 60;
const NINETY_SECONDS = 90;
const TWO_MINUTES = 120;
const TWO_PATHS = 2;

// Names that the manifests of the build give a route or a rendered path,
// although they look like the payloads Next.js lists beside another route, or
// like a dynamic segment. Each comes from a real build of Next.js 16.4.6.
describe("classifyRoutes names that the manifests give", () => {
  it("keeps an App Router page named like the payload of a Pages Router page", () => {
    expect.hasAssertions();

    const route = "/guide.rsc";
    const build = buildOf({
      appPages: functionsOf(route),
      prerenders: [
        prerenderOf(route, every(NINETY_SECONDS)),
        prerenderOf(`${route}.rsc`, every(NINETY_SECONDS), route),
      ],
      staticFiles: [staticFileOf("/guide", "server", "pages", "guide.html")],
    });
    const facts = { appRouterRoutes: [route], renderedPaths: [route] };

    expect(classifyRoutes(withFacts(build, facts))).toStrictEqual([
      routeOf("/guide", "static"),
      routeOf(route, "isr", { revalidate: spanOf(NINETY_SECONDS) }),
    ]);
  });

  it("keeps an App Router page named like the payload of a segment", () => {
    expect.hasAssertions();

    const route = "/manual.segments/reference.segment.rsc";
    const build = buildOf({ appPages: functionsOf(route) });

    expect(
      classifyRoutes(withFacts(build, { appRouterRoutes: [route] })),
    ).toStrictEqual([routeOf(route, "dynamic")]);
  });
});

describe("classifyRoutes paths that the prerender manifest gives", () => {
  it("counts a path named like the payload of another path once", () => {
    expect.hasAssertions();

    const route = "/chapters/[slug]";
    const twoMinutes = every(TWO_MINUTES);
    const build = buildOf({
      appPages: functionsOf(route),
      prerenders: [
        prerenderOf("/chapters/one", twoMinutes, route),
        prerenderOf("/chapters/one.rsc", twoMinutes, route),
        prerenderOf("/chapters/one.rsc", twoMinutes, route),
        prerenderOf("/chapters/one.rsc.rsc", twoMinutes, route),
        placeholderOf(route),
      ],
    });
    const facts = { renderedPaths: ["/chapters/one", "/chapters/one.rsc"] };

    expect(classifyRoutes(withFacts(build, facts))).toStrictEqual([
      routeOf(route, "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(TWO_MINUTES),
      }),
    ]);
  });

  it("counts a path whose value is written like a dynamic segment", () => {
    expect.hasAssertions();

    const route = "/catalog/[group]/[id]";
    const minute = every(ONE_MINUTE);
    const paths = ["/catalog/first/[group]", "/catalog/first/second"];
    const build = buildOf({
      pages: pagesOf(route),
      prerenders: [
        ...paths.map((id) => prerenderOf(id, minute, route)),
        prerenderOf("/_next/data/build-id/catalog/first/[group].json", minute),
        placeholderOf(route),
      ],
    });

    expect(
      classifyRoutes(withFacts(build, { renderedPaths: paths })),
    ).toStrictEqual([
      routeOf(route, "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(ONE_MINUTE),
      }),
    ]);
  });
});

// Names that only look like the payloads or the dynamic segments of another
// route. Each comes from a real build in which Next.js listed the route in
// its own table.
describe("classifyRoutes names that look like a payload", () => {
  it("keeps a page of the Pages Router named like the payload of another", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: pagesOf("/guide.rsc"),
      staticFiles: [staticFileOf("/guide", "server", "pages", "guide.html")],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/guide", "static"),
      routeOf("/guide.rsc", "dynamic"),
    ]);
  });

  it("keeps pages and paths of the Pages Router named like App Router payloads", () => {
    expect.hasAssertions();

    const route = "/edition/[slug]";
    const minute = every(ONE_MINUTE);
    const build = buildOf({
      pages: pagesOf(route),
      prerenders: [
        prerenderOf("/edition/one", minute, route),
        prerenderOf("/edition/one.rsc", minute, route),
        prerenderOf("/_next/data/build-id/edition/one.json", minute, route),
      ],
      staticFiles: [
        staticFileOf(
          "/books.segments/chapter",
          "server",
          "pages",
          "books.segments",
          "chapter.html",
        ),
        staticFileOf("/x/_next/data/help", "server", "pages", "help.html"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/books.segments/chapter", "static"),
      routeOf(route, "isr", {
        paths: TWO_PATHS,
        revalidate: spanOf(ONE_MINUTE),
      }),
      routeOf("/x/_next/data/help", "static"),
    ]);
  });
});

describe("classifyRoutes names that look like a dynamic segment or an internal page", () => {
  it("reads a bracket inside a segment as part of its name", () => {
    expect.hasAssertions();

    const route = "/report[old]copy";
    const build = buildOf({
      pages: pagesOf(route),
      prerenders: [prerenderOf(route, every(ONE_MINUTE))],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });

  it("leaves out the internal names of the router whose folder a file is in", () => {
    expect.hasAssertions();

    const pagesRouter = buildOf({
      staticFiles: [
        staticFileOf("/_not-found", "server", "pages", "_not-found.html"),
        staticFileOf("/_global-error", "server", "pages", "_global-error.html"),
        staticFileOf("/404", "server", "pages", "404.html"),
      ],
    });
    const appRouter = buildOf({
      appPages: functionsOf("/"),
      prerenders: [prerenderOf("/", NEVER)],
      staticFiles: [
        staticFileOf("/_not-found", "server", "app", "_not-found.html"),
        staticFileOf("/404", "server", "app", "404.html"),
      ],
    });

    expect(classifyRoutes(pagesRouter)).toStrictEqual([
      routeOf("/_global-error", "static"),
      routeOf("/_not-found", "static"),
    ]);
    expect(classifyRoutes(appRouter)).toStrictEqual([
      routeOf("/", "static"),
      routeOf("/404", "static"),
    ]);
  });
});
