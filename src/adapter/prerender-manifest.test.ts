import { describe, expect, it, vi } from "vitest";
import { prerenderedOf, readPrerendered } from "./prerender-manifest.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";

vi.setConfig({ testTimeout: 5000 });

interface Case {
  readonly manifest: unknown;
  readonly what: string;
}

const THIRTY_SECONDS = 30;
const ONE_HOUR = 3600;
const NULL_VALUE: unknown = JSON.parse("null");
// As Next.js writes it: the rendered paths under `routes`, the shells of the
// routes with dynamic segments under `dynamicRoutes`.
const MANIFEST = {
  dynamicRoutes: { "/blog/[slug]": { fallback: false } },
  routes: {
    "/about": {
      dataRoute: "/about.rsc",
      initialRevalidateSeconds: THIRTY_SECONDS,
      srcRoute: "/about",
    },
    "/blog/a": {
      dataRoute: "/blog/a.rsc",
      initialRevalidateSeconds: false,
      srcRoute: "/blog/[slug]",
    },
    "/robots.txt": {
      dataRoute: NULL_VALUE,
      initialRevalidateSeconds: false,
      srcRoute: "/robots.txt",
    },
    "/sitemap.xml": { initialRevalidateSeconds: ONE_HOUR },
  },
  version: 4,
};
const PRERENDERED = {
  dataRoutes: ["/about.rsc", "/blog/a.rsc"],
  owners: {
    "/about": "/about",
    "/blog/a": "/blog/[slug]",
    "/robots.txt": "/robots.txt",
  },
  paths: ["/about", "/blog/a", "/robots.txt", "/sitemap.xml"],
  revalidateTimes: { "/about": THIRTY_SECONDS, "/sitemap.xml": ONE_HOUR },
};
const NOTHING = { dataRoutes: [], owners: {}, paths: [], revalidateTimes: {} };
const WITHOUT_ROUTE_NAMES = {
  routes: {
    "/a": { dataRoute: "a.rsc", srcRoute: 1 },
    "/b": { dataRoute: ["/b.rsc"], srcRoute: NULL_VALUE },
  },
};

const writeManifest = async (text: string): Promise<string> => {
  const distDir = await makeTempDir();
  await fs.writeFile(path.join(distDir, "prerender-manifest.json"), text);
  return distDir;
};

describe(prerenderedOf, () => {
  it("gives every rendered path, and the seconds of those that revalidate", () => {
    expect.hasAssertions();

    expect(prerenderedOf(MANIFEST)).toStrictEqual(PRERENDERED);
  });

  it.each<Case>([
    { manifest: JSON.parse("null"), what: "a document that holds only null" },
    { manifest: "text", what: "a document that holds only a text" },
    { manifest: {}, what: "a manifest without routes" },
    { manifest: { routes: "none" }, what: "routes that are not a mapping" },
    {
      manifest: { routes: [{ initialRevalidateSeconds: ONE_HOUR }] },
      what: "routes in a list",
    },
    {
      manifest: { routes: { "0": {}, about: {} } },
      what: "names that are not paths",
    },
    {
      manifest: { routes: { "/list": [], "/null": NULL_VALUE } },
      what: "paths with nothing said of them",
    },
    {
      manifest: { routes: { "/text": "bad" } },
      what: "a path with a text said of it",
    },
  ])("finds nothing in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(prerenderedOf(manifest)).toStrictEqual(NOTHING);
  });

  it("leaves out a route or a payload that is not named like a path", () => {
    expect.hasAssertions();

    expect(prerenderedOf(WITHOUT_ROUTE_NAMES)).toStrictEqual({
      ...NOTHING,
      paths: ["/a", "/b"],
    });
  });
});

describe("prerenderedOf with times it cannot take", () => {
  it.each<Case>([
    { manifest: { routes: { "/a": {} } }, what: "a route without a time" },
    {
      manifest: { routes: { "/a": { initialRevalidateSeconds: "60" } } },
      what: "a time that is not a number",
    },
    {
      manifest: { routes: { "/a": { initialRevalidateSeconds: -1 } } },
      what: "a time below zero",
    },
    {
      manifest: JSON.parse(
        '{"routes":{"/a":{"initialRevalidateSeconds":1e999}}}',
      ),
      what: "a time too large to be a number",
    },
  ])("finds a path without a time in $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(prerenderedOf(manifest)).toStrictEqual({
      ...NOTHING,
      paths: ["/a"],
    });
  });

  it("keeps a time of zero seconds, which a lockfile can hold", () => {
    expect.hasAssertions();

    expect(
      prerenderedOf({ routes: { "/a": { initialRevalidateSeconds: 0 } } }),
    ).toStrictEqual({
      ...NOTHING,
      paths: ["/a"],
      revalidateTimes: { "/a": 0 },
    });
  });
});

describe(readPrerendered, () => {
  it("reads the paths and times from the manifest in the build directory", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(JSON.stringify(MANIFEST));

    await expect(readPrerendered(distDir)).resolves.toStrictEqual(PRERENDERED);
  });

  it("finds nothing in a build directory without the manifest", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();

    await expect(readPrerendered(distDir)).resolves.toStrictEqual(NOTHING);
  });

  it("fails on a manifest that is not JSON, so nothing wrong is recorded", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest("not json");

    await expect(readPrerendered(distDir)).rejects.toThrow(SyntaxError);
  });
});
