import { describe, expect, it, vi } from "vitest";
import {
  hasDynamicSegment,
  isPublicRoute,
  isRouteName,
  toRouteName,
  withoutBasePath,
  withoutIndex,
  withoutLocale,
} from "./route-names.js";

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

describe(isRouteName, () => {
  it.each(["/", "/blog/[slug]", "/a.rsc/b", "/_next/static/chunk"])(
    "takes %s for a route",
    (name) => {
      expect.hasAssertions();
      expect(isRouteName(name)).toBe(true);
    },
  );

  it.each([
    "/blog.rsc",
    "/blog/a.segments/_tree.segment.rsc",
    "/_next/data/build-id/blog.json",
    "/docs/_next/data/build-id/blog.json",
  ])("takes %s for a payload of a route", (name) => {
    expect.hasAssertions();
    expect(isRouteName(name)).toBe(false);
  });
});

describe(isPublicRoute, () => {
  it.each(["/404", "/500", "/_error", "/_global-error", "/_not-found"])(
    "leaves out %s, which Next.js adds on its own",
    (route) => {
      expect.hasAssertions();
      expect(isPublicRoute(route)).toBe(false);
    },
  );

  it.each(["/", "/about", "/404/help", "/errors/_error"])(
    "keeps %s",
    (route) => {
      expect.hasAssertions();
      expect(isPublicRoute(route)).toBe(true);
    },
  );
});

describe(hasDynamicSegment, () => {
  it.each(["/blog/[slug]", "/docs/[...parts]", "/shop/[[...filters]]"])(
    "finds the dynamic segment of %s",
    (route) => {
      expect.hasAssertions();
      expect(hasDynamicSegment(route)).toBe(true);
    },
  );

  it("finds none in a route that stands for one path", () => {
    expect.hasAssertions();
    expect(hasDynamicSegment("/blog/first")).toBe(false);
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

describe(toRouteName, () => {
  it("encodes every white space, so the route stays one field of a line", () => {
    expect.hasAssertions();
    expect(toRouteName("/a b\tc d")).toBe("/a%20b%09c%20d");
  });

  it("leaves a route without white space as it is", () => {
    expect.hasAssertions();
    expect(toRouteName("/blog/[slug]")).toBe("/blog/[slug]");
  });
});
