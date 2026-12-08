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
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const THIRTY_SECONDS = 30;
const ONE_PATH = 1;
const TWO_PATHS = 2;
const LOCALES = ["en", "fr"];

describe("classifyRoutes static files", () => {
  it("classifies a page that exists only as an HTML file as static", () => {
    expect.hasAssertions();

    const build = buildOf({
      staticFiles: [
        staticFileOf("/legacy", "server", "pages", "legacy.html"),
        staticFileOf("/sitemap.xml", "server", "app", "sitemap.xml.body"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/legacy", "static"),
      routeOf("/sitemap.xml", "static"),
    ]);
  });
});

describe("classifyRoutes static file locations", () => {
  it("finds a static metadata route wherever the server folder keeps it", () => {
    expect.hasAssertions();

    const build = buildOf({
      staticFiles: [
        staticFileOf(
          "/sitemap.xml",
          "server",
          "route-cache",
          "APP_ROUTE",
          "sitemap.xml.body",
        ),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/sitemap.xml", "static"),
    ]);
  });

  it("ignores a folder that only shares a prefix with the server folder", () => {
    expect.hasAssertions();

    const build = buildOf({
      staticFiles: [staticFileOf("/legacy", "server-old", "legacy.html")],
    });

    expect(classifyRoutes(build)).toStrictEqual([]);
  });
});

describe("classifyRoutes files that are not routes", () => {
  it("ignores assets, public files and the payload files of pages", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [functionOf("/legacy")],
      staticFiles: [
        staticFileOf("/_next/static/chunks/a.js", "static", "chunks", "a.js"),
        staticFileOf("/robots.txt", "..", "public", "robots.txt"),
        staticFileOf("/legacy.rsc", "server", "rsc-fallback.json"),
        staticFileOf("/old", "server", "pages", "old.html"),
        staticFileOf("/old.rsc", "server", "pages", "old.rsc"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/legacy", "dynamic"),
      routeOf("/old", "static"),
    ]);
  });
});

describe("classifyRoutes static file precedence", () => {
  it("leaves out the error pages among the static files", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        staticFiles: [
          staticFileOf("/404", "server", "pages", "404.html"),
          staticFileOf("/en/500", "server", "pages", "en", "500.html"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([]);
  });

  it("prefers what a function says over a static file of the same route", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: functionsOf("/legacy"),
      staticFiles: [staticFileOf("/legacy", "server", "pages", "legacy.html")],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/legacy", "dynamic"),
    ]);
  });
});

describe("classifyRoutes i18n", () => {
  it("keeps one line for a page built once per locale", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: functionsOf("/legacy/ssr", "/en/legacy/ssr", "/fr/legacy/ssr"),
        staticFiles: [
          staticFileOf("/en", "server", "pages", "en.html"),
          staticFileOf("/fr", "server", "pages", "fr.html"),
          staticFileOf("/en/legacy", "server", "pages", "en", "legacy.html"),
          staticFileOf("/fr/legacy", "server", "pages", "fr", "legacy.html"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "static"),
      routeOf("/legacy", "static"),
      routeOf("/legacy/ssr", "dynamic"),
    ]);
  });

  it("does not count the locale copies of a page as paths", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: functionsOf("/legacy/ssg", "/en/legacy/ssg", "/fr/legacy/ssg"),
        prerenders: [
          prerenderOf("/en/legacy/ssg", every(THIRTY_SECONDS), "/legacy/ssg"),
          prerenderOf("/fr/legacy/ssg", every(THIRTY_SECONDS), "/legacy/ssg"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/legacy/ssg", "isr", { revalidate: spanOf(THIRTY_SECONDS) }),
    ]);
  });
});

describe("classifyRoutes i18n paths", () => {
  it("counts the paths of a dynamic-segment page across locales", () => {
    expect.hasAssertions();

    const route = "/legacy/posts/[id]";
    const build = buildOf(
      {
        prerenders: [
          prerenderOf("/en/legacy/posts/1", NEVER, route),
          prerenderOf("/fr/legacy/posts/1", NEVER, route),
          placeholderOf("/en/legacy/posts/[id]", route),
          placeholderOf("/fr/legacy/posts/[id]", route),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf(route, "static", { paths: TWO_PATHS }),
    ]);
  });
});

describe("classifyRoutes locale-like segments", () => {
  it("strips a locale only when it is a whole path segment", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: functionsOf("/english", "/en-gb/about"),
        staticFiles: [
          staticFileOf("/french", "server", "pages", "french.html"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/en-gb/about", "dynamic"),
      routeOf("/english", "dynamic"),
      routeOf("/french", "static"),
    ]);
  });
});

describe("classifyRoutes folders named like a locale", () => {
  it("keeps a page in a folder named like a locale under its own route", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [
          functionOf("/fr/offers"),
          functionOf("/en/fr/offers"),
          functionOf("/fr/fr/offers"),
          functionOf("/fr/news"),
          functionOf("/en/fr/news"),
          functionOf("/fr/fr/news"),
        ],
        prerenders: [
          prerenderOf("/en/fr/news", every(THIRTY_SECONDS), "/fr/news"),
          prerenderOf("/fr/fr/news", every(THIRTY_SECONDS), "/fr/news"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/fr/news", "isr", { revalidate: spanOf(THIRTY_SECONDS) }),
      routeOf("/fr/offers", "dynamic"),
    ]);
  });

  it("leaves App Router routes alone even when they start like a locale", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        appPages: functionsOf("/en/[slug]"),
        prerenders: [
          prerenderOf("/en/a", NEVER, "/en/[slug]"),
          placeholderOf("/en/[slug]"),
        ],
        staticFiles: [
          staticFileOf("/fr/feed.xml", "server", "app", "fr", "feed.xml.body"),
          staticFileOf("/en/old", "server", "pages-old", "en", "old.html"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/en/[slug]", "static", { paths: ONE_PATH }),
      routeOf("/en/old", "static"),
      routeOf("/fr/feed.xml", "static"),
    ]);
  });
});
