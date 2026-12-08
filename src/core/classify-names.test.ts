import {
  NEVER,
  buildOf,
  edgeFunctionOf,
  every,
  functionOf,
  mountedFunctionOf,
  prerenderOf,
  routeOf,
  spanOf,
  staticFileOf,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import type { FunctionOutput } from "./build-result.js";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

const ONE_MINUTE = 60;
const BASE_PATH = "/docs";
const NO_LOCALES: readonly string[] = [];
const LOCALES = ["en", "fr"];

const mounted = (route: string): FunctionOutput =>
  mountedFunctionOf(route, BASE_PATH);

describe("classifyRoutes with a base path", () => {
  it("names every route without the base path", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        appPages: [
          mounted("/"),
          mounted("/news"),
          mounted("/news.rsc"),
          mounted("/account"),
          mounted("/_not-found"),
        ],
        appRoutes: [mounted("/api/echo")],
        pages: [mounted("/_error"), mounted("/legacy-ssr")],
        pagesApi: [mounted("/api/hello")],
        prerenders: [
          prerenderOf("/", NEVER),
          prerenderOf("/news", every(ONE_MINUTE)),
        ],
        staticFiles: [
          staticFileOf("/legacy", "server", "pages", "legacy.html"),
        ],
      },
      NO_LOCALES,
      BASE_PATH,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "static"),
      routeOf("/account", "dynamic"),
      routeOf("/api/echo", "dynamic"),
      routeOf("/api/hello", "dynamic"),
      routeOf("/legacy", "static"),
      routeOf("/legacy-ssr", "dynamic"),
      routeOf("/news", "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });
});

describe("classifyRoutes with a base path that routes repeat", () => {
  it("takes the base path off once", () => {
    expect.hasAssertions();

    const build = buildOf(
      { appPages: [mounted("/docs/guide"), mounted("/docsearch")] },
      NO_LOCALES,
      BASE_PATH,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/docs/guide", "dynamic"),
      routeOf("/docsearch", "dynamic"),
    ]);
  });

  it("names a function on the edge runtime without the base path too", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        appPages: [edgeFunctionOf("app/edge/page", "/docs/edge")],
        pages: [edgeFunctionOf("pages/index", "/docs")],
      },
      NO_LOCALES,
      BASE_PATH,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "dynamic"),
      routeOf("/edge", "dynamic"),
    ]);
  });
});

describe("classifyRoutes home page of the Pages Router", () => {
  it("names a home page that runs on request `/`, not by its file", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [
        functionOf("/index"),
        functionOf("/_next/data/build-id/index.json"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/", "dynamic")]);
  });

  it("finds the prerender of the home page under the name of its file", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [functionOf("/index"), functionOf("/about")],
      prerenders: [
        prerenderOf("/", every(ONE_MINUTE), "/index"),
        prerenderOf("/about", NEVER),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "isr", { revalidate: spanOf(ONE_MINUTE) }),
      routeOf("/about", "static"),
    ]);
  });

  it("keeps one line for a home page built once per locale", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [functionOf("/index"), functionOf("/en"), functionOf("/fr")],
        prerenders: [
          prerenderOf("/en", NEVER, "/index"),
          prerenderOf("/fr", NEVER, "/index"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/", "static")]);
  });
});

describe("classifyRoutes routes that are really at /index", () => {
  it("keeps a page of the Pages Router whose route is `/index`", () => {
    expect.hasAssertions();

    const build = buildOf({ pages: [functionOf("/index/index")] });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/index", "dynamic")]);
  });

  it("keeps that page when it is built once per locale", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [
          functionOf("/index/index"),
          functionOf("/en/index"),
          functionOf("/fr/index"),
        ],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/index", "dynamic")]);
  });

  it("keeps that page on the edge runtime, where its pathname is its route", () => {
    expect.hasAssertions();

    const build = buildOf({
      pages: [edgeFunctionOf("pages/index/index", "/index")],
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/index", "dynamic")]);
  });

  it("keeps a route of the App Router at `/index`", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: [functionOf("/index"), functionOf("/index/index.rsc")],
      prerenders: [
        prerenderOf("/index", NEVER),
        prerenderOf("/index/index.rsc", NEVER, "/index"),
      ],
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/index", "static")]);
  });
});

describe("classifyRoutes names that look like something else", () => {
  it("keeps a page of the App Router at `/404` or `/500`", () => {
    expect.hasAssertions();

    const build = buildOf({
      appPages: [functionOf("/404"), functionOf("/500")],
      pages: [functionOf("/_error")],
      prerenders: [prerenderOf("/500", NEVER)],
      staticFiles: [staticFileOf("/404", "server", "pages", "404.html")],
    });

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/404", "dynamic"),
      routeOf("/500", "static"),
    ]);
  });

  it("leaves out the error pages that the Pages Router renders itself", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        pages: [
          functionOf("/404"),
          functionOf("/en/404"),
          functionOf("/_error"),
          functionOf("/en/_error"),
        ],
        prerenders: [prerenderOf("/en/404", NEVER, "/404")],
      },
      LOCALES,
    );

    expect(classifyRoutes(build)).toStrictEqual([]);
  });

  it("keeps a route handler whose name ends in .rsc", () => {
    expect.hasAssertions();

    const build = buildOf(
      {
        appPages: [mounted("/"), mounted("/index.rsc")],
        appRoutes: [mounted("/data.rsc"), mounted("/data.rsc.rsc")],
        prerenders: [prerenderOf("/data.rsc", every(ONE_MINUTE))],
      },
      NO_LOCALES,
      BASE_PATH,
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/", "dynamic"),
      routeOf("/data.rsc", "isr", { revalidate: spanOf(ONE_MINUTE) }),
    ]);
  });
});
