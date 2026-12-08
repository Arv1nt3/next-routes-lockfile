import {
  buildOf,
  edgeFunctionOf,
  routeOf,
  withFacts,
} from "./classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { classifyRoutes } from "./classify.js";

vi.setConfig({ testTimeout: 1000 });

// Next.js names an index file of the Pages Router on the edge runtime
// differently from version to version and between its two bundlers. The
// middleware manifest of the build has the route under the id of the output.
describe("classifyRoutes index files on the edge runtime", () => {
  it("takes the route from the manifest when the output names the file", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({ pages: [edgeFunctionOf("pages/shop/index", "/shop/index")] }),
      { edgeRoutes: { "pages/shop/index": "/shop" } },
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/shop", "dynamic")]);
  });

  it("keeps a route that ends in /index when the output cuts it short", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({ pages: [edgeFunctionOf("pages/deep/index", "/deep")] }),
      { edgeRoutes: { "pages/deep/index": "/deep/index" } },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/deep/index", "dynamic"),
    ]);
  });

  it("keeps both an index file and a page at /index of the same folder", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({
        pages: [
          edgeFunctionOf("pages/deep/index", "/deep"),
          edgeFunctionOf("pages/deep/index/index", "/deep/index"),
        ],
      }),
      {
        edgeRoutes: {
          "pages/deep/index": "/deep",
          "pages/deep/index/index": "/deep/index",
        },
      },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/deep", "dynamic"),
      routeOf("/deep/index", "dynamic"),
    ]);
  });
});

describe("classifyRoutes API routes in an index file", () => {
  it("takes the route of one on the edge runtime from the manifest", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({ pagesApi: [edgeFunctionOf("pages/api/index", "/api/index")] }),
      { edgeRoutes: { "pages/api/index": "/api" } },
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/api", "dynamic")]);
  });

  it("keeps one on the Node.js runtime, which is named by its route", () => {
    expect.hasAssertions();

    const build = buildOf({
      pagesApi: [{ id: "/api", pathname: "/api", sourcePage: "api/index" }],
    });

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/api", "dynamic")]);
  });
});

describe("classifyRoutes edge functions the manifest does not list", () => {
  it("names a function by its pathname", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({
        appPages: [edgeFunctionOf("app/edge/page", "/edge")],
        pages: [edgeFunctionOf("pages/e-ssr", "/e-ssr")],
      }),
      { edgeRoutes: { "pages/other": "/other" } },
    );

    expect(classifyRoutes(build)).toStrictEqual([
      routeOf("/e-ssr", "dynamic"),
      routeOf("/edge", "dynamic"),
    ]);
  });

  it("does not look up a function of the App Router there", () => {
    expect.hasAssertions();

    const build = withFacts(
      buildOf({ appPages: [edgeFunctionOf("app/edge/page", "/edge")] }),
      { edgeRoutes: { "app/edge/page": "/elsewhere" } },
    );

    expect(classifyRoutes(build)).toStrictEqual([routeOf("/edge", "dynamic")]);
  });
});
