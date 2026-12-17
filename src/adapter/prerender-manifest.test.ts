import {
  buildOf,
  functionsOf,
  routeOf,
  withFacts,
} from "../core/classify.fixtures.js";
import { describe, expect, it, vi } from "vitest";
import { prerenderedOf, readPrerendered } from "./prerender-manifest.js";
import { classifyRoutes } from "../core/classify.js";
import fs from "node:fs/promises";
import { makeTempDir } from "../shared/temp-dir.fixtures.js";
import path from "node:path";
import { readManifests } from "../shared/build-identity.js";

vi.setConfig({ testTimeout: 5000 });

interface Case {
  readonly manifest: unknown;
  readonly what: string;
}

const THIRTY_SECONDS = 30;
const ONE_HOUR = 3600;
const BELOW_ZERO = -1;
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
    "/sitemap.xml": {
      dataRoute: NULL_VALUE,
      initialRevalidateSeconds: ONE_HOUR,
      srcRoute: NULL_VALUE,
    },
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
    "/a": { dataRoute: "a.rsc", initialRevalidateSeconds: false, srcRoute: "" },
    "/b": { dataRoute: "", initialRevalidateSeconds: false, srcRoute: "b" },
  },
};

// An entry as Next.js writes it, with the time given.
const entryAfter = (seconds: unknown): unknown => ({
  dataRoute: NULL_VALUE,
  initialRevalidateSeconds: seconds,
  srcRoute: NULL_VALUE,
});

// An entry as Next.js writes it with one of its fields set to another value,
// or with no value, which is a field left out.
const WRITTEN = {
  dataRoute: "/a.rsc",
  initialRevalidateSeconds: false,
  srcRoute: "/a",
};
const entryWith = (field: string, value?: unknown): unknown => ({
  ...WRITTEN,
  [field]: value,
});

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

  it("rejects the whole entry when its route or payload is not a path", () => {
    expect.hasAssertions();

    expect(prerenderedOf(WITHOUT_ROUTE_NAMES)).toStrictEqual(NOTHING);
  });
});

describe("prerenderedOf an entry that Next.js did not write", () => {
  it.each<Case>([
    {
      manifest: { routes: { "/a": { impossible: true } } },
      what: "fields of its own",
    },
    {
      manifest: {
        routes: { "/a": entryWith("initialRevalidateSeconds") },
      },
      what: "no time",
    },
    {
      manifest: {
        routes: { "/a": entryWith("initialRevalidateSeconds", "60") },
      },
      what: "a time that is a text",
    },
    {
      manifest: {
        routes: { "/a": entryWith("initialRevalidateSeconds", true) },
      },
      what: "a time that is true",
    },
    {
      manifest: { routes: { "/a": entryWith("srcRoute") } },
      what: "no route",
    },
    {
      manifest: { routes: { "/a": entryWith("srcRoute", THIRTY_SECONDS) } },
      what: "a route that is a number",
    },
    {
      manifest: { routes: { "/a": entryWith("dataRoute") } },
      what: "no payload",
    },
    {
      manifest: { routes: { "/a": entryWith("dataRoute", ["/a.rsc"]) } },
      what: "a payload in a list",
    },
  ])("leaves out a path with $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(prerenderedOf(manifest)).toStrictEqual(NOTHING);
  });
});

describe("prerenderedOf with invalid field values", () => {
  it.each<Case>([
    {
      manifest: { routes: { "/a": entryAfter(BELOW_ZERO) } },
      what: "a time below zero",
    },
    {
      manifest: { routes: { "/a": entryAfter(Number.POSITIVE_INFINITY) } },
      what: "a time too large to be a number",
    },
    {
      manifest: { routes: { "/a": entryWith("srcRoute", "relative") } },
      what: "a relative source route",
    },
    {
      manifest: { routes: { "/a": entryWith("dataRoute", "relative") } },
      what: "a relative data route",
    },
  ])("rejects the entire entry for $what", ({ manifest }) => {
    expect.hasAssertions();

    expect(prerenderedOf(manifest)).toStrictEqual(NOTHING);
  });

  it("keeps a time of zero seconds, which a lockfile can hold", () => {
    expect.hasAssertions();

    expect(prerenderedOf({ routes: { "/a": entryAfter(0) } })).toStrictEqual({
      ...NOTHING,
      paths: ["/a"],
      revalidateTimes: { "/a": 0 },
    });
  });
});

describe("prerenderedOf with a damaged entry named like a payload", () => {
  it("uses only the intact entries to classify routes", () => {
    expect.hasAssertions();

    const damaged = {
      dataRoute: "bogus",
      initialRevalidateSeconds: BELOW_ZERO,
      srcRoute: "nonsense",
    };
    const facts = prerenderedOf({
      routes: { "/a": WRITTEN, "/a.rsc": damaged },
    });
    const build = withFacts(buildOf({ appPages: functionsOf("/a") }), {
      dataRoutes: facts.dataRoutes,
      pathOwners: facts.owners,
      renderedPaths: facts.paths,
      revalidateTimes: facts.revalidateTimes,
    });

    expect(facts.paths).toStrictEqual(["/a"]);
    expect(classifyRoutes(build)).toStrictEqual([routeOf("/a", "dynamic")]);
  });
});

describe(readPrerendered, () => {
  it("reads the paths and times from the manifest in the build directory", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest(JSON.stringify(MANIFEST));

    expect(readPrerendered(await readManifests(distDir))).toStrictEqual(
      PRERENDERED,
    );
  });

  it("finds nothing in a build directory without the manifest", async () => {
    expect.hasAssertions();

    const distDir = await makeTempDir();

    expect(readPrerendered(await readManifests(distDir))).toStrictEqual(
      NOTHING,
    );
  });

  it("fails on a manifest that is not JSON, so nothing wrong is recorded", async () => {
    expect.hasAssertions();

    const distDir = await writeManifest("not json");

    const files = await readManifests(distDir);

    expect(() => readPrerendered(files)).toThrow(SyntaxError);
  });
});
