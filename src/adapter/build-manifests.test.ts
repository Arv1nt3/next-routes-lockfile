import {
  appRoutesOf,
  edgeRoutesOf,
  readAppRoutes,
  readEdgeRoutes,
} from "./build-manifests.js";
import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { readManifests } from "../shared/build-identity.js";

vi.setConfig({ testTimeout: 5000 });

interface Case {
  readonly manifest: unknown;
  readonly what: string;
}

// As Next.js writes it: every function under its route, with the name of its
// entry, which is the id of its output.
const EDGE_MANIFEST = {
  functions: {
    "/api/edge": { name: "pages/api/edge", page: "/api/edge" },
    "/edge/page": { name: "app/edge/page", page: "/edge/page" },
    "/shop": { name: "pages/shop/index", page: "/shop" },
  },
  middleware: {},
  version: 3,
};
const EDGE_ROUTES = {
  "pages/api/edge": "/api/edge",
  "pages/shop/index": "/shop",
};

// As Next.js writes it: the route of every file under `app`.
const ROUTES_MANIFEST = {
  "/(shop)/cart/page": "/cart",
  "/api/echo/route": "/api/echo",
  "/page": "/",
  "/sitemap.xml/route": "/sitemap.xml",
};
const APP_ROUTES = {
  handlers: ["/api/echo", "/sitemap.xml"],
  routes: ["/cart", "/api/echo", "/", "/sitemap.xml"],
};

const writeManifest = async (
  text: string,
  ...segments: readonly string[]
): Promise<string> => {
  const distDir = await makeTempDir();
  const file = path.join(distDir, ...segments);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, text);
  return distDir;
};

describe(edgeRoutesOf, () => {
  it("gives the route of each function of the Pages Router by its entry", () => {
    expect.hasAssertions();

    expect(edgeRoutesOf(EDGE_MANIFEST)).toStrictEqual(EDGE_ROUTES);
  });

  it.each<Case>([
    { manifest: JSON.parse("null"), what: "a document that holds only null" },
    { manifest: "text", what: "a document that holds only a text" },
    { manifest: {}, what: "a manifest without functions" },
    {
      manifest: { functions: "none" },
      what: "functions that are not a mapping",
    },
    {
      manifest: { functions: [{ name: "pages/x" }] },
      what: "functions in a list",
    },
    {
      manifest: { functions: { other: { name: "pages/other" } } },
      what: "a function under a name that is not a route",
    },
    {
      manifest: { functions: { "/a": "x" } },
      what: "a function without details",
    },
    {
      manifest: { functions: { "/a": {} } },
      what: "a function without a name",
    },
    {
      manifest: { functions: { "/a": { name: 1 } } },
      what: "a name that is not a text",
    },
  ])("finds no routes in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(edgeRoutesOf(manifest)).toStrictEqual({});
  });
});

describe(appRoutesOf, () => {
  it("requires well-formed file names and public names independently", () => {
    expect.hasAssertions();

    expect(
      appRoutesOf({
        "/bad\u0000file/route": "/other",
        "/file/route": "/wrong\uD800name",
        "/good/route": "/good",
      }),
    ).toStrictEqual({ handlers: ["/good"], routes: ["/good"] });
  });

  it("gives every route, and the routes of the route handlers among them", () => {
    expect.hasAssertions();

    expect(appRoutesOf(ROUTES_MANIFEST)).toStrictEqual(APP_ROUTES);
  });

  it("gives a route whose folders hold a line or paragraph separator", () => {
    expect.hasAssertions();

    const manifest = {
      "/(a\u{2028}b)/line/x.rsc/route": "/line/x.rsc",
      "/c\u{2029}d/page": "/c\u{2029}d",
    };

    expect(appRoutesOf(manifest)).toStrictEqual({
      handlers: ["/line/x.rsc"],
      routes: ["/line/x.rsc", "/c\u{2029}d"],
    });
  });

  it.each<Case>([
    { manifest: JSON.parse("null"), what: "a document that holds only null" },
    { manifest: ["/api/route"], what: "a list" },
    { manifest: { "/api/route": 1 }, what: "a route that is not a text" },
    { manifest: { "/api/route": "api" }, what: "a route without a slash" },
    { manifest: { "invalid/route": "/ghost" }, what: "a file without a slash" },
    { manifest: { "/unrelated": "/second" }, what: "a file of no kind" },
    { manifest: { "/api/xroute": "/api" }, what: "a file named like one" },
    {
      manifest: { "/pages/about": "/about" },
      what: "a file that starts like one",
    },
  ])("finds no routes in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(appRoutesOf(manifest)).toStrictEqual({ handlers: [], routes: [] });
  });
});

describe(readEdgeRoutes, () => {
  it("reads the routes from the manifest in the build directory", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(
      JSON.stringify(EDGE_MANIFEST),
      "server",
      "middleware-manifest.json",
    );

    expect(readEdgeRoutes(await readManifests(distDir))).toStrictEqual(
      EDGE_ROUTES,
    );
  });

  it("finds no routes in a build directory without the manifest", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();

    expect(readEdgeRoutes(await readManifests(distDir))).toStrictEqual({});
  });

  it("fails on a manifest that is not JSON, so nothing wrong is recorded", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(
      "not json",
      "server",
      "middleware-manifest.json",
    );

    const files = await readManifests(distDir);

    expect(() => readEdgeRoutes(files)).toThrow(SyntaxError);
  });
});

describe(readAppRoutes, () => {
  it("reads the routes from the manifest in the build directory", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(
      JSON.stringify(ROUTES_MANIFEST),
      "app-path-routes-manifest.json",
    );

    expect(readAppRoutes(await readManifests(distDir))).toStrictEqual(
      APP_ROUTES,
    );
  });

  it("finds no routes in a build directory without the manifest", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();

    expect(readAppRoutes(await readManifests(distDir))).toStrictEqual({
      handlers: [],
      routes: [],
    });
  });
});
