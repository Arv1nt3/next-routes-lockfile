import { describe, expect, it, vi } from "vitest";
import {
  hasDynamicSegment,
  isPublicRoute,
  pathTestOf,
  routeTestsOf,
  withPlaceholders,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
} from "./route-names.js";
import type { Router } from "./route-names.js";

vi.setConfig({ testTimeout: 1000 });

interface Naming {
  readonly name: string;
  readonly route: string;
}

interface Mounted extends Naming {
  readonly basePath: string;
}

interface Localized extends Naming {
  readonly locales: readonly string[];
}

const LOCALES = ["en", "fr"];

// A build whose manifests name no route and no rendered path.
const NOTHING_NAMED = (): boolean => false;

describe("routeTestsOf for the App Router", () => {
  const tests = routeTestsOf(
    ["/", "/blog", "/index", "/feed.rsc", "/feed.rsc.rsc"],
    NOTHING_NAMED,
  );
  const isAppRoute = tests.app;

  it.each([
    "/",
    "/blog/[slug]",
    "/a.rsc/b",
    "/_next/static/chunk",
    "/books.segments/chapter",
    "/books.segments/chapter.rsc",
    "/books.segments/one.segment.rsc/more",
    "/x/_next/data/help",
  ])("takes %s for a route of the App Router", (name) => {
    expect.hasAssertions();
    expect(isAppRoute(name)).toBe(true);
  });

  it.each([
    "/blog.rsc",
    "/blog/a.segments/_tree.segment.rsc",
    String.raw`\blog\a.segments\_tree.segment.rsc`,
    "/blog/a.segments/b\u{2028}c/_tree.segment.rsc",
    "/_next/data/build-id/blog.json",
  ])("takes %s for a payload of a route of the App Router", (name) => {
    expect.hasAssertions();
    expect(isAppRoute(name)).toBe(false);
  });

  it("takes a name that ends in .rsc for a route when no page has that payload", () => {
    expect.hasAssertions();
    expect(isAppRoute("/feed.rsc")).toBe(true);
    expect(isAppRoute("/feed.rsc.rsc")).toBe(false);
    expect(isAppRoute("/other.segments.rsc")).toBe(true);
  });

  it("knows the payloads of the home page and of a page at /index", () => {
    expect.hasAssertions();
    expect(isAppRoute("/index.rsc")).toBe(false);
    expect(isAppRoute("/index/index.rsc")).toBe(false);
    expect(routeTestsOf(["/"], NOTHING_NAMED).app("/index.rsc")).toBe(false);
    expect(routeTestsOf(["/about"], NOTHING_NAMED).app("/index.rsc")).toBe(
      true,
    );
  });
});

describe("routeTestsOf for the Pages Router", () => {
  const tests = routeTestsOf(["/blog", "/guide", "/books"], NOTHING_NAMED);

  it.each([
    "/blog.rsc",
    "/guide.rsc",
    "/books.segments/chapter",
    String.raw`\blog\a.segments\_tree.segment.rsc`,
    "/x/_next/data/help",
  ])(
    "takes %s for a route of the Pages Router, which has no .rsc payloads",
    (name) => {
      expect.hasAssertions();
      expect(tests.pages(name)).toBe(true);
    },
  );

  it("takes a data route for a payload of a page of the Pages Router", () => {
    expect.hasAssertions();
    expect(tests.pages("/_next/data/build-id/blog.json")).toBe(false);
  });
});

describe(isPublicRoute, () => {
  it.each<[string, Router | undefined]>([
    ["/404", "pages"],
    ["/500", "pages"],
    ["/_error", "pages"],
    ["/_global-error", "app"],
    ["/_not-found", "app"],
    ["/404", undefined],
    ["/500", undefined],
    ["/_error", undefined],
    ["/_global-error", undefined],
    ["/_not-found", undefined],
  ])(
    "leaves out %s of the router %s, which Next.js adds on its own",
    (route, router) => {
      expect.hasAssertions();
      expect(isPublicRoute(route, router)).toBe(false);
    },
  );

  it.each<[string, Router | undefined]>([
    ["/", "app"],
    ["/about", "pages"],
    ["/404/help", undefined],
    ["/errors/_error", "pages"],
    ["/404", "app"],
    ["/500", "app"],
    ["/_not-found", "pages"],
  ])("keeps %s of the router %s", (route, router) => {
    expect.hasAssertions();
    expect(isPublicRoute(route, router)).toBe(true);
  });
});

describe(pathTestOf, () => {
  it.each<[string, string]>([
    ["/blog/[slug]", "/blog/a"],
    ["/blog/[slug]", "/en/blog/a"],
    ["/docs/[...parts]", "/docs/a/b"],
    ["/shop/[[...filters]]", "/shop"],
    ["/[lang]/news/[slug]", "/en/news/first"],
    ["/feed/(..)photo/[id]", "/feed/(..)photo/1"],
    ["/(.)[id]", "/(.)two"],
    ["/blog/[slug]", "/blog/[draft]"],
    ["/about", "/about"],
    ["/about", "/en/about"],
  ])("takes %s rendered as %s for a path", (route, id) => {
    expect.hasAssertions();
    expect(pathTestOf(route, NOTHING_NAMED)(id)).toBe(true);
  });

  it.each<[string, string]>([
    ["/blog/[slug]", "/blog/[slug]"],
    ["/blog/[slug]", "/en/blog/[slug]"],
    ["/docs/[...parts]", "/docs/[...parts]"],
    ["/shop/[[...filters]]", "/shop/[[...filters]]"],
    ["/[lang]/news/[slug]", "/en/news/[slug]"],
    ["/[lang]/news/[slug]", "/[lang]/news/first"],
    ["/(.)[id]", "/(.)[id]"],
  ])("takes %s listed as %s for the route itself", (route, id) => {
    expect.hasAssertions();
    expect(pathTestOf(route, NOTHING_NAMED)(id)).toBe(false);
  });
});

describe(hasDynamicSegment, () => {
  it.each([
    "/blog/[slug]",
    "/docs/[...parts]",
    "/shop/[[...filters]]",
    "/(.)[id]",
    "/feed/(..)[id]",
    "/a/b/(..)(..)[id]",
    "/(...)[...parts]",
  ])("finds the dynamic segment of %s", (route) => {
    expect.hasAssertions();
    expect(hasDynamicSegment(route)).toBe(true);
  });

  it.each([
    "/blog/first",
    "/report[old]copy",
    "/a[b]",
    "/[b]c",
    "/[]",
    "/(.)photo",
    "/(....)[id]",
    "/x(.)[id]",
    "/[id](.)",
    "/(group)[id]",
  ])("finds none in %s, which stands for one path", (route) => {
    expect.hasAssertions();
    expect(hasDynamicSegment(route)).toBe(false);
  });
});

describe(withoutBasePath, () => {
  it.each<Mounted>([
    { basePath: "/docs", name: "/docs/news", route: "/news" },
    { basePath: "/docs", name: "/docs", route: "/" },
    { basePath: "/docs", name: "/docs/docs/guide", route: "/docs/guide" },
    { basePath: "/a/b", name: "/a/b/blog/[slug]", route: "/blog/[slug]" },
    { basePath: "", name: "/news", route: "/news" },
    { basePath: "", name: "/", route: "/" },
  ])("reads $name under '$basePath' as $route", (mounted) => {
    expect.hasAssertions();
    expect(withoutBasePath(mounted.name, mounted.basePath)).toBe(mounted.route);
  });

  it.each(["/docsearch", "/other/docs/news", "/"])(
    "leaves %s alone, which is not under the base path",
    (name) => {
      expect.hasAssertions();
      expect(withoutBasePath(name, "/docs")).toBe(name);
    },
  );
});

describe(withoutLocale, () => {
  it.each<Localized>([
    { locales: LOCALES, name: "/en/about", route: "/about" },
    { locales: LOCALES, name: "/fr/about", route: "/about" },
    { locales: LOCALES, name: "/fr", route: "/" },
    { locales: ["en", "en-US"], name: "/en-US/about", route: "/about" },
  ])("reads $name as $route", (localized) => {
    expect.hasAssertions();
    expect(withoutLocale(localized.name, localized.locales)).toBe(
      localized.route,
    );
  });

  it.each<Localized>([
    { locales: LOCALES, name: "/english", route: "/english" },
    { locales: LOCALES, name: "/about/en", route: "/about/en" },
    { locales: [], name: "/en/about", route: "/en/about" },
  ])("leaves $name alone with the locales $locales", (localized) => {
    expect.hasAssertions();
    expect(withoutLocale(localized.name, localized.locales)).toBe(
      localized.route,
    );
  });
});

describe(withoutIndex, () => {
  it.each<Naming>([
    { name: "/index", route: "/" },
    { name: "/index/index", route: "/index" },
    { name: "/index/index/archive", route: "/index/archive" },
  ])("reads the page file $name as the route $route", ({ name, route }) => {
    expect.hasAssertions();
    expect(withoutIndex(name)).toBe(route);
  });

  it.each(["/about", "/indexes", "/blog/index", "/index/[id]"])(
    "leaves %s alone",
    (name) => {
      expect.hasAssertions();
      expect(withoutIndex(name)).toBe(name);
    },
  );
});

describe(withPlaceholders, () => {
  it.each<Naming>([
    { name: "/shop/[id]/icon.png", route: "/shop/-/icon.png" },
    { name: "/[lang]/docs/[...parts]/icon.png", route: "/-/docs/-/icon.png" },
    { name: "/shop/[[...filters]]/icon.png", route: "/shop/-/icon.png" },
    { name: "/a[b]c/[]/[d]", route: "/a[b]c/[]/-" },
    { name: "/(.)[id]/icon.png", route: "/(.)[id]/icon.png" },
    { name: "/sitemap.xml", route: "/sitemap.xml" },
  ])("names $name as $route", ({ name, route }) => {
    expect.hasAssertions();

    expect(withPlaceholders(name)).toBe(route);
  });
});
